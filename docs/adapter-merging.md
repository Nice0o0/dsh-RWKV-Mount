# Can adapters be merged? Six attempts and what they showed

English | [简体中文](adapter-merging.zh-CN.md) | [Back to README](../README.md)

With one base model and several capabilities, the first instinct is to combine two adapters into one. We tried six times; all six failed. This page records the method, the measurements and the reason for each, so nobody has to repeat them.

**Short version**: a single adapter cannot hold two mutually exclusive output targets. Coexistence needs either a per-request switch or an engine change that gates on the input.

---

## Why merge at all

The engine accepts one `adapter_id` per request. When a request needs two capabilities at once — 「宝宝，给我画一个红色的圆」 asks for both a persona and a drawing — a single adapter cannot serve it.

The two adapters under test (both trained on `rwkv7-g1m-2.9b`, rank 16):

| adapter | trained on | behaviour on a natural prompt |
|---|---|---|
| `neko` | catgirl conversation | 「主人我累了」→ full persona; 「画一个圆」→ narrates using a paintbrush |
| `svg` | icon → SVG markup | 「画一个圆」→ `<svg>`; 「主人我累了」→ repetition loop |

They give **opposite answers to the same input**, which is the root of every failure below.

---

## Attempt 1: linear merge

### Method

MiSS computes `Y = base(X) + scale · S @ D.T`. Two adapters share the same `S` (same rank, same layout), so:

```
S @ D₁.T + S @ D₂.T  =  S @ (D₁ + D₂).T
```

**Exact, not an approximation.** An offline `D₁ + D₂` is a valid adapter.

### Measurements

| weights | draw a circle | persona (venting) | persona (good morning) | common sense |
|---|---|---|---|---|
| 0.85/0.15 | ❌ prose | ✅ full | ❌ none | ✅ 365 |
| 0.5/0.5 | ❌ a row of dots `....` | ❌ none | ❌ none | ✅ 365 |
| 0.15/0.85 | ✅ SVG | ❌ loop | ❌ unrelated | ❌ **720 days** |

**Both sides are weakened.** At 85:15 the intent was neko-dominant, yet 15% of svg pressure was enough to push 「早安」 — a weak trigger — out of the persona (the stronger trigger 「主人我累了」 survives).

### Why it fails

The two D matrices are nearly orthogonal (`cos ≈ 0.03`), so nothing cancels — the model receives **two full-strength instructions**.

And MiSS has no gate: an adapter applies to every input. neko stays in persona on a drawing request; svg stays in markup mode on a common-sense question (turning 365 days into 240, then inventing a fake Q&A).

Adding them hands the model two contradictory orders.

---

## Attempt 2: structural merges

Instead of changing only the weight, change **where** each adapter contributes:

| rule | method | result |
|---|---|---|
| `concat` | put two rank-16 D side by side into rank 32 | ❌ outputs dots |
| `gated` | weight per tensor by its norm | ❌ 「当前不支持画图功能」|
| `layers` | layers 0-15 from A, 16-31 from B | ❌ degrades to 24.7 days |
| `targets` | attention from A, FFN from B | ❌ repetition loop |
| `project` | remove B's component inside A, then concat | ❌ same as neko alone |

### Why `concat` cannot work at all

`S` is defined as:

```
S[t,j] = Σ X[t,k]   where k % rank == j
```

**rank decides which input features each channel collects.** Measured:

```
S32[:, :16] + S32[:, 16:] == S16     error 3.8e-06
```

Rank-32 splits every rank-16 channel back into an even/odd half. Therefore:

| packing | distance from the true sum |
|---|---|
| `[D₁+D₂, D₁+D₂]` (duplicate) | **6.1e-05** (exact) |
| `[D₁, D₂]` (side by side) | **220.8** (wrong) |

A D trained at rank 16 sees, at rank 32, "the sum of only half its inputs". **Any rank change invalidates a trained adapter.**

`layers` and `targets` fail differently: 32 layers × 6 projections are trained together, so the output is not "some layers gained a persona" but "the whole forward path is shifted". Splitting them runs the model down a path it never saw.

---

## Attempt 3: joint training (cross answers = SVG only)

### Method

Mixed corpus: 4000 neko + 4000 svg + 800 cross rows. The cross prompt was "Draw X, in character as my catgirl" and **the answer was SVG only**.

### Result

| checkpoint | circle + persona | persona alone | SVG alone |
|---|---|---|---|
| 200 | ❌ narrates drawing | ⚠️ weak | ❌ prose |
| 400 | ❌ narrates drawing | ⚠️ weak | ❌ prose |
| 600 | ❌ narrates drawing | ⚠️ weak | ❌ prose |
| 800 | ❌ narrates drawing | ✅ full | ❌ prose |

**No checkpoint emitted `<svg>`.**

### Why it fails

The cross prompt asked for a persona; the answer carried none. The model learned exactly the inverse of the intent — it mapped "drawing request" wholesale onto "narrate painting".

**Data disagreeing with the target**, the same class of error as the HTML run where the contract demanded `<!DOCTYPE html>` and no training row had one.

---

## Attempt 4: joint training (cross answers = persona + SVG)

### Method

Fix the attempt-3 mistake. Cross answers became:

```
主人主人，宝宝画好垃圾桶了哦~（开心地摇尾巴）
<svg xmlns="http://www.w3.org/2000/svg" width="800" viewBox="0 0 64 64"><path d="M39 0H25a2...
```

with a dedicated contract:

```
You are a catgirl assistant who also draws. For a drawing request:
first one short catgirl sentence, then immediately the complete <svg> element
on the next line. No other prose, no Markdown fence.
```

### Result

| checkpoint | cross request | SVG alone |
|---|---|---|
| 200 | ❌ narrates painting | ❌ ASCII triangle |
| 800 | ❌ narrates painting | ❌ ASCII triangle |

**SVG capability was lost entirely.**

### Key observation

With the literal word "SVG" in the prompt, both appear:

```
用猫娘的语气写一段 SVG 代码，画一个红色的圆
→ 喵呜~这是我画的红色圆圆！（歪着头，尾巴轻轻摇晃）
  <svg width="800" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#FF0000"/>
```

**But this is not the adapter's contribution** — the base model does the same when the instruction spells out both. Under a natural phrasing (「宝宝，给主人画一个红色的圆」, no "SVG") all four checkpoints fail.

---

## Attempt 5: NoRA (trainable A)

### Method

MiSS fixes `S` (the mechanical `k % rank == j` grouping). NoRA instead uses

```
Y = base(X) + (X @ A.T) @ B.T
```

with **A trainable**, so in principle it can learn to project different inputs into different directions — a gate.

### Result

Behaviour was **identical to MiSS**:

| input | NoRA r16 | MiSS |
|---|---|---|
| contains "SVG" | ✅ markup, no persona | ✅ same |
| persona only | ✅ persona | ✅ same |
| natural drawing | ❌ narrates painting | ❌ same |

**A trainable A changed nothing.**

### Why

Both have a single **low-rank bottleneck** (2560 → 16). NoRA's A is trainable, but compression is itself "find the average-best reduction", and the difference between the two input classes is smoothed away in it.

---

## Attempt 6: rank 32

### Method

Hypothesis: rank 16 was the capacity limit; double it.

### The data rejected the hypothesis

```
block 0 receptance:  rank(neko)=16  rank(svg)=16  rank(both)=32
                     best rank-16 fit keeps 92.9% of the energy
```

Stacked, the two span the full 32, but a rank-16 approximation retains **93%** of the energy. **Rank 16 was not the bottleneck.**

### The real mechanism: gradient conflict

The jointly trained D correlates with neither source:

```
cos(joint_D, neko_D) = +0.269
cos(joint_D, svg_D)  = +0.182
```

**It learned neither direction; it learned a weak compromise.**

```
One D serving two sample classes
  → their gradients point opposite ways (one toward a Chinese distribution,
    one toward ASCII)
  → the average is near zero
  → what remains is a faint common trend
```

**Nothing to do with rank or parameter count** — the two tasks' gradients fight over the same parameters.

### The character-distribution evidence

| training answers | CJK | ASCII | other |
|---|---|---|---|
| neko | **82.0%** | 11.3% | 6.7% |
| svg | **0.0%** | **100.0%** | 0.0% |

Character-set Jaccard overlap is **2.3%** (neko uses 1928 distinct characters, svg 76, 45 shared).

**The two tasks compete for the same output distribution**, and their token subsets barely intersect.

---

## Side result: how much general ability a fine-tune costs

Twelve machine-checkable probes (common sense, arithmetic, reasoning, language, code):

| adapter | score | D-matrix L2 |
|---|---|---|
| bare base | 12/12 | — |
| **neko (step 200)** | **12/12** | 0.312 |
| **NoRA (800 steps)** | **12/12** | — |
| svg (1500 steps) | 10/12 | 0.957 |
| joint2 (800 steps) | 10/12 | 0.534 |

**The safe zone sits around L2 < 0.4.** The damage follows **semantic proximity**, not random corruption:

```
svg adapter lost "common sense - days in a year" (answered 240) and "reasoning - logic"
joint2 lost "arithmetic - comparison" and "reasoning - sorting"
```

**Watch the D-matrix L2 during training and probe general ability once it passes 0.4** rather than trusting the loss. NoRA's column normalisation constrains the offset, which is why it still scores 12/12 after 800 steps — its value is being gentler, not stronger.

---

## What actually works

| approach | both capabilities at once | cost |
|---|---|---|
| **per-request routing** (current) | ❌ one at a time | 0 |
| two-pass generation (plugin concatenates) | ✅ | +0.5 s latency |
| engine-side input-dependent gating | ✅ | build environment + a day |

**Per-request switching is mathematically equivalent to a gated MoE**, just coarser (one expert per request instead of per token). When a request needs one capability — nearly always — that is enough.

**Gating does not create "personified markup"**, it only chooses between directions that already exist. Making one expert do both still requires its own training data to contain both, which attempts 3 and 4 show is not achievable at 2.9B with rank 16.

---

## Reproducing

Both merge scripts are kept in the repository and all six rules run end to end (they register and infer), useful as a technical check:

```bash
# linear merge
python -I scripts/merge-adapters.py --out mix.pth --weights 0.6,0.4 a.pth b.pth

# the five structural rules
python -I scripts/merge-adapters-rules.py --rule concat --out mix.pth a.pth b.pth
```

Both depend on `write_adapter_pth` from `rwkv-peft-work/peft2lightning.py`: the engine's C++ PTH reader wants a hand-built pickle, and a re-zipped `torch.save` registers as `adapter content digest mismatch`.
