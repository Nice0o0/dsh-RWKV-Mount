# dsh-rwkv-mount

English | [简体中文](README.md)

Per-request **state / adapter hot-mounting** for RWKV-7, as a [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plugin.

Each user message is first classified by the **bare base model**, which picks the capability to install; the user's **original prompt** then runs on the mounted model:

```
User message
   ↓
① Route    bare base model + capability cards  →  one mount_capability call
   ↓
② Mount    per-request state_id / adapter_id
   ↓
③ Run      the mounted model answers the original prompt  →  tool loop / final answer
```

One base model, a set of 10–24 MB capability modules, assembled per request — instead of a full copy of the weights for every skill.

| | Many full models | This plugin |
|---|---|---|
| Add a capability | Train another full checkpoint | Train a few-tens-of-MB adapter |
| Switch capability | Restart the server with new weights | Per-request, same process |
| Store one capability | Several GB | 10–24 MB |
| Who chooses | The user, by hand | **The base model decides** (or you name it) |
| Prefix cache | Wiped on every switch | Survives while the mount is kept |

A **state** changes which initial state the model enters the task from; an **adapter** changes each layer's local weight mapping. For injecting one specific skill the adapter has far more capacity than the state — see [the measurements](docs/state-vs-adapter.md).

---

## Pre-trained capabilities

Skip training entirely: [`models/`](models/) ships three ready-to-mount **g1m** adapters (two for 2.9B and one for 7.2B; older g1l artifacts live under `models/legacy-g1l/`), plus catalogs that wire them up.

| File | Size | Kind | Base model | What it does |
|---|---|---|---|---|
| `neko-adapter-g1m.pth` | 23.7 MB | adapter | g1m **2.9B** | Catgirl persona |
| `svg-adapter-g1m.pth` | 23.7 MB | adapter | g1m **2.9B** | Draw SVG |
| `neko-adapter-72b.pth` | 37.8 MB | adapter | g1m **7.2B** | Catgirl persona |

For **g1m 2.9B** (the registered `adapter_id` values must match [`models/capabilities.json`](models/capabilities.json)):

```bash
cd models
for pair in "neko-g1m:neko-adapter-g1m.pth" "svg-g1m:svg-adapter-g1m.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/$file\"}"
done
```

Then point `catalogPath` at [`models/capabilities.json`](models/capabilities.json) (for g1m **7.2B**, register `neko-72b:neko-adapter-72b.pth` and point `catalogPath` at [`models/capabilities-72b.json`](models/capabilities-72b.json)).

> **Each adapter only works on the base model it was trained on.** Adapters carry a `base_fingerprint` and the server rejects them on a different base at inference time. States (in `models/legacy-g1l/`) check structure only, so a wrong base loads silently and degrades output. See [models/README.md](models/README.md) (Chinese) for exact checkpoints and trade-offs.

## Quick start

### 1. Install the plugin

In DSH Desktop, open the sidebar: **Plugins → Add plugin**, and paste this repository's URL:

```
https://github.com/Nice0o0/dsh-RWKV-Mount
```

Install, then choose **Enable now**. A **RWKV Mount** section appears under **Settings**, and an
**RWKV Mount** tab appears in every conversation.

> Building from source instead: `npm install && npm run build` produces `lib/index.js` (host) and
> `lib/client.js` (settings page). Point **Add plugin** at the local folder, or
> `link:/absolute/path/to/dsh-RWKV-Mount`.

### 2. Run the backend

**Recommended: [RWKV-Infer4CUDA](https://github.com/Nice0o0/RWKV-Infer4CUDA)** — a lightweight pure-CUDA inference edition derived from `rwkv_lightning_cuda`, 100% wire-compatible with per-request `state_id` / `adapter_id` hot-mounting, Continuous Batching, W8A16 `.rwkvq` quantization, and `RWKV_CUDA_GRAPH=1` acceleration (upstream [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda) remains fully compatible too). llama.cpp's slot state is a conversation prefix cache that a different prompt invalidates, so it cannot mount anything.

Download the pre-built Windows or Linux x64 archive from **[RWKV-Infer4CUDA Releases](https://github.com/Nice0o0/RWKV-Infer4CUDA/releases)** (bundles `rwkv_infer_server`, `rwkv_quantize`, the vocab file, and all CUDA runtime libraries — **unzip and run, no compilation needed**; supports both `.pth` and W8A16 `.rwkvq`):

**Windows (PowerShell):**

```powershell
$env:RWKV_CUDA_GRAPH = "1"
.\rwkv_infer_server.exe `
  --model-path C:\path\to\rwkv7-g1m-2.9b-*.pth `
  --vocab-path .\rwkv_vocab_v20230424.txt `
  --host 127.0.0.1 --port 8000
```

**Linux (Bash):**

```bash
RWKV_CUDA_GRAPH=1 ./rwkv_infer_server \
  --model-path /path/to/rwkv7-g1m-2.9b-*.pth \
  --vocab-path ./rwkv_vocab_v20230424.txt \
  --host 127.0.0.1 --port 8000
```

> Tip: for 7.2B or tight VRAM, quantize offline to W8A16 with the bundled `rwkv_quantize` (`./rwkv_quantize model.pth model_w8.rwkvq`); the source fingerprint is preserved so BF16-trained adapters still match.
>
> **Non-NVIDIA GPUs (e.g., AMD ROCm/HIP):** `RWKV-Infer4CUDA` is a pure CUDA backend (NVIDIA `sm_75`+ only). On non-NVIDIA hardware such as AMD GPUs, use upstream **[rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)** as the inference backend instead — build from source with `-DRWKV_GPU_BACKEND=HIP` (see its [HIP documentation](https://github.com/Alic-Li/rwkv_lightning_cuda/blob/main/hip/doc/README.md)). Its HTTP API, default port, and per-request `state_id` / `adapter_id` mounting protocol are 100% compatible with this plugin, so all remaining steps stay the same.

### 3. Load the capabilities

The [`models/`](models/) folder ships ready-to-mount g1m adapters. Register them once per
server start (the server keeps them in memory only):

```bash
cd models
for pair in "neko-g1m:neko-adapter-g1m.pth" "svg-g1m:svg-adapter-g1m.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/$file\"}"
done
```

No pre-trained file fits your use case? Train your own — see [docs/training.md](docs/training.md) (training uses `rwkv_miss_tune` / `rwkv_state_tune` from `rwkv_lightning_cuda` or `RWKV-PEFT`; the exported artifacts load directly in `RWKV-Infer4CUDA`).

### 4. Configure

Under **Settings → RWKV Mount**:

| Field | Value |
|---|---|
| Server address | `http://127.0.0.1:8000` |
| Upstream model id | the id `/v1/models` returns |
| **catalogPath** | absolute path to [`models/capabilities.json`](models/capabilities.json) |

Changes apply on the next message — no restart. Press **Refresh status**: seeing
`N / M capabilities mountable` means the catalog and the server agree. Then send a message and open
the **RWKV Mount** tab to watch the routing decision and the mount.

> Prefer your own catalog? [`examples/capabilities.filled.json`](examples/capabilities.filled.json) is
> a three-card example template (neko, SVG, data tables); edit the `adapterId` values and point `catalogPath` at your copy. The schema
> is documented in [docs/cards.md](docs/cards.md).

---


## Why dynamic mounting

The usual answer to "this model needs a new skill" is to train another full model:

```
model_final.pth
model_final_v2.pth
model_final_this_one_is_final.pth
```

This plugin changes the layer instead: **weights are a stable base, capabilities are attachments
mounted at request time.**

```
the model that actually runs this request = base + the state/adapter mounted for it
```

| | Many full models | This plugin |
|---|---|---|
| Add a capability | train another full checkpoint | train a tens-of-MB adapter |
| Switch capability | restart onto new weights | same process, per request |
| Store one capability | several GB | 10–24 MB |
| Who decides | the user picks | **the base model decides** |
| Prefix cache | invalidated every switch | kept while the mount holds |

**State** changes which initial state the model enters the task from — the start of its trajectory.
**Adapter** changes each layer's local weight mapping.
Those are different degrees of freedom, which is what makes them good at different things; see the
measurements above.

---

## What you can do with it

- **Route by capability**: "draw a cat" installs the graphics capability, "turn this into a table" the table one, "hello" nothing.
- **Per-request hot mounting**: one loaded base model serves consecutive requests with different capabilities. No restart, no model swap.
- **Three ways to name the mount**: let the base model choose, pin one in settings, or override per message.
- **Capability cards are the configuration**: one JSON file describes what exists and what each mounts.
- **Verified before offered**: cards referencing ids the server does not have are withheld from the router.
- **Built-in trace viewer**: the "RWKV Mount" tab shows each request's routing choice, the resolved mount, and the exact bytes the model received.

---

## Three ways to mount

| Way | Where | Scope | Extra generations |
|---|---|---|---|
| **Message directive** | `@state:xxx` in the chat box | That one message | **0** |
| **Fixed mount** | Settings → Fixed mount | Every message | **0** |
| **Capability routing** | Automatic | Fallback | 1 |

```
@mount:svg-graphics draw a cat
@state:state-01a2 @adapter:tables-final @scale:0.3 turn this into a table
@unmount what is 2+2
```

See [Three ways to mount](docs/mounting.md) for the full syntax.

---

## Does a persona cost you ability?

A capability that rewrites how the model talks can also damage how it thinks. Measured on 300 items
across six benchmarks (50 each from mmlu, hellaswag, winogrande, gsm8k, MATH-500, HumanEval), with the
catgirl persona mounted:

| | mmlu | hellaswag | winogrande | gsm8k | MATH-500 | HumanEval | **avg** |
|---|---:|---:|---:|---:|---:|---:|---:|
| bare | 28% | 38% | 30% | 46% | 26% | 0% | **28.0%** |
| + state | **38%** | **52%** | 12% | **50%** | 20% | 0% | **28.7%** |
| + adapter | 24% | 22% | **34%** | 48% | 12% | 0% | **23.3%** |

**The adapter costs about 5 points; the state costs nothing measurable.** The adapter's damage
concentrates in reasoning (hellaswag 38% → 22%) and competition maths (MATH-500 26% → 12%) — it changes
six weight families across every layer, so some collateral is expected. The state only moves
`time_state` (10.5 MB vs 23.7 MB), and lands within noise of the bare model.

Two caveats worth reading before quoting these numbers:

- **Prompt choice flips the conclusion.** Running the same items under the plugin's *agent* prompt
  instead of plain benchmark prompts made both mounts look 20+ points *better* than bare — because
  the agent prompt pushed the bare model into endless `<think>` blocks (33% of items came back empty)
  and mounting merely cured that. Benchmark prompts are the only fair basis.
- **50 items means ±7%.** The −4.7 average sits at the noise edge; the per-benchmark drops are the
  believable part.

Full method, scoring rules per benchmark, and reproduction steps:
**[docs/capability-retention.md](docs/capability-retention.md)**.


## When the mount is re-decided

The default is to route once on the first message and keep the mount — a route costs one extra
generation, and switching invalidates the server's prefix cache.

| Trigger | When |
|---|---|
| `first` | the session's first message |
| `cleared` | the first message after the session mount was cleared |
| `explicit` | the user asks to switch ("switch to the tables capability") or `routeEveryMessage` is on |
| `topic-shift` | the message shares too little with the mounted capability's topic |
| `mount-unavailable` | the mounted state/adapter has disappeared from the server |
| `retry` | the previous route failed (backend unreachable) or `refreshEveryMessages` elapsed |

(Note: bare acknowledgements/greetings short-circuit directly with `via: "filler"` without spending a routing generation.)

Details in [docs/routing.md](docs/routing.md).

---

## Known limits

- **One state and one adapter per request**: the server's interface takes single values; no multi-adapter stacking.
- **Server restarts clear states and adapters**: re-upload them; the plugin re-checks the inventory after a mount failure.
- **A state carries no record of the weights it was trained on**: the server validates structure only. A wrong state does not error — the output just degrades.
- **2.9B-class models understand semantics poorly**: they emit well-formed output consistently, but "draw a thermometer" may produce an unrelated shape. That is a base model limit, not a mounting bug.
- **No parallel tool calls** (RWKV emits one call per step).
- **Images and attachments** become `[image]` / `[file]` placeholders.
- **Training needs a base model at its original precision**: quantized bases are inference-only.
- **`adapterScale` defaults to the manifest's 1.0**: an adapter trained on a small corpus may over-fire; measure it and record the value in the card.

---

## Documentation

| Document | Contents |
|---|---|
| [Capability cards](docs/cards.md) | Fields, how to write descriptions, the `system` override |
| [Three ways to mount](docs/mounting.md) | Directives, fixed mount, priority |
| [When the mount is re-decided](docs/routing.md) | Re-route triggers, topic-shift detection |
| [Settings](docs/settings.md) | Every field and its default |
| [Training capabilities](docs/training.md) | Data sources, converters, byte rules, artifact checks |
| [State vs adapter](docs/state-vs-adapter.md) | Measurements and stacking results |
| [Merging adapters](docs/adapter-merging.md) | Six merge attempts, why each failed |
| [Capability retention](docs/capability-retention.md) | Full benchmark method: datasets, per-benchmark scoring, prompt sensitivity (Chinese) |
| [Troubleshooting](docs/troubleshooting.md) | Trace tab, on-disk format, symptoms |
| [Relationship to dsh-rwkv-plugin](docs/relationship.md) | Coexistence, provider id conflict |
| [Development](docs/development.md) | Bundling, tests, code layout |

---

## Credits

The idea comes from [From State Tuning and MiSS to Dynamic State & Adapter Loading](https://zhuanlan.zhihu.com/p/2084593015339991309) (Alic-Li) — "Base + State + Adapter = the model this request actually runs"; the recommended inference backend is [RWKV-Infer4CUDA](https://github.com/Nice0o0/RWKV-Infer4CUDA) (MIT), built on the HTTP protocol and training tools from [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda); the plugin skeleton and wire protocol come from [dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin); the model, tokenizer, and method from [RWKV](https://github.com/BlinkDL/RWKV-LM) (Apache-2.0), [rwkv-tokenizer](https://github.com/cahya-wirawan/rwkv-tokenizer) (MIT OR Apache-2.0), and [MiSS](https://arxiv.org/abs/2409.15371).

Training datasets: [svgrepo](https://huggingface.co/datasets/nyuuzyou/svgrepo) (CC0/Apache/PD/MIT subsets), [wikitables](https://huggingface.co/datasets/penfever/wikitables) (Wikipedia, CC BY-SA derived), and [NekoQA-10K](https://huggingface.co/datasets/liumindmind/NekoQA-10K) (Apache-2.0).

Released under [MIT](LICENSE).
