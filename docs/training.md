# Training capability files

English | [简体中文](training.zh-CN.md) | [Back to README](../README.en.md)

The plugin only mounts; the artifacts are yours to train. This page covers where the data comes from,
how to turn it into a corpus, the training parameters that actually work, the byte-level rules the
corpus must obey, and the health check that catches a bad artifact before it costs you a turn.

## Where the data comes from

The first attempt used 55 hand-written templates repeated a few hundred times. Every artifact from it
failed: loss fell to 0.07, but the products either emitted EOS immediately or answered "2+2?" with an
SVG document. The corpus was too small — the model memorised it instead of learning the mapping.

These public datasets are what replaced it.

### SVG: nyuuzyou/svgrepo

| | |
|---|---|
| URL | https://huggingface.co/datasets/nyuuzyou/svgrepo |
| Contents | SVGRepo icons, split by license, each row a `title` plus `svg_content` |
| Download | CC0 5.4 MB / Apache 5.4 MB / PD 18 MB / MIT 15 MB (zstd) |
| Rows | CC0 11,354 / Apache 17,783 / PD 42,257 / MIT 62,274 = **133,668** |

Only CC0, Apache, PD and MIT were used — the CC_NC, GPL and Logo subsets were left out.

### Tables: penfever/wikitables

| | |
|---|---|
| URL | https://huggingface.co/datasets/penfever/wikitables |
| Contents | Wikipedia tables, each row a `tableData` grid of cells plus page/section titles |
| Download | 1.9 GB (one gzip'd JSON array) |
| Usable rows | 68,715 tables scanned, 20,000 kept |

### Persona: liumindmind/NekoQA-10K

| | |
|---|---|
| URL | https://huggingface.co/datasets/liumindmind/NekoQA-10K |
| Contents | 10,066 Chinese catgirl Q&A pairs, `{instruction, output}` |
| License | Apache-2.0 |

## Converters

### Persona

```bash
node scripts/build-persona-corpus.ts \
  --input /path/to/NekoQA-10K.json \
  --out data/neko.jsonl \
  --persona "You are a catgirl assistant. Call the user 主人, end sentences with 喵~ or 的说喵, and keep a cute, clingy, anime tone."
```

### SVG

```bash
# download (set https_proxy if your environment requires a proxy)
for lic in cc0 Apache PD MIT; do
  curl -sSL "https://huggingface.co/datasets/nyuuzyou/svgrepo/resolve/main/svgrepo-${lic}.jsonl.zst" \
    -o "/path/to/datasets/svgrepo/${lic}.jsonl.zst"
done

# convert
for lic in cc0 Apache PD MIT; do
  node --experimental-strip-types scripts/build-corpus-from-dataset.ts \
    --input "/path/to/datasets/svgrepo/${lic}.jsonl.zst" \
    --out "data/p2-${lic}.jsonl" --limit 30000 --max-tokens 900
done
cat data/p2-*.jsonl > data/svg-real.jsonl     # 67,831 rows
```

### Tables

```bash
curl -sSL "https://huggingface.co/datasets/penfever/wikitables/resolve/main/tables.json.gz" \
  -o "/path/to/datasets/wikitables/tables.json.gz"

node --experimental-strip-types scripts/build-tables-from-wikitables.ts \
  --input "/path/to/datasets/wikitables/tables.json.gz" \
  --out data/tables-real.jsonl --limit 20000
```

## Filtering

Both converters reject rows; they do not take everything.

**SVG** — dropped when the document contains `<image>` (raster), `<script>`, or `<foreignObject>`;
when it is not a single `<svg>` root; when attributes are malformed; or when it exceeds the token
budget. Accepted rows are normalised losslessly: the XML prologue, comments and `<title>`/`<desc>` are
stripped (they restate the prompt) and whitespace between elements is collapsed, so the model learns
one compact line.

**Tables** — dropped when rows < 3, columns > 7, rows > 12, column counts disagree, or when the header
has a blank cell over a populated column (which means the real header lives outside `tableData`, so
inventing `Column N` would teach the model to emit meaningless headers).

Two conclusion-sentence traps, both hit and fixed:

- `1929 leads on 1929` — a year column was treated as a number to aggregate. A column whose values are
  all plausible years (four digits, 1000–2100) is now treated as a label.
- `Column 1` as a header — the first row was a blank spanning cell, so the real header was missing.
  Such tables are now rejected outright.

## Token budget (important)

`rwkv_miss_tune` aborts the whole run when one row exceeds `--ctx`:

```
rwkv_miss_tune: Training row exceeds ctx; use a longer context bucket (truncation forbidden)
```

The world tokenizer averages about **1.2 tokens per character**, so a character-count cap silently
overshoots:

| Cap | Result |
|---|---|
| `--max-chars 1800` | 25% of rows over 1024 tokens, run aborts |
| **exact token count, `--max-tokens 900`** | everything fits |

The converters therefore count tokens with the vendored tokenizer instead of estimating.

## Training parameters

> **Note:** [RWKV-Infer4CUDA](https://github.com/Nice0o0/RWKV-Infer4CUDA) is a pure CUDA inference engine (no training binaries). Train adapters/states with `rwkv_miss_tune` / `rwkv_state_tune` from [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda) (or `RWKV-PEFT`), then register the exported `.pth` directly on `RWKV-Infer4CUDA`.

Use the values the engine's own docs give; the numbers below were verified end to end.

| Trainer | Command | Output |
|---|---|---|
| adapter | `rwkv_miss_tune --rank 16 --alpha 16 --targets all --ctx 1024 --chunk 512 --batch-size 8 --epochs 1 --max-steps 800 --lr 1e-4 --lr-final 1e-5 --warmup-steps 10 --wkv_tape` | 23.7 MB |
| state | `rwkv_state_tune --ctx 1024 --chunk 512 --batch-size 16 --max-steps 1200 --lr 1e-4 --lr-final 1e-5 --warmup-steps 10` | 10.5 MB |

**The learning rate is the easiest thing to get wrong.** `rwkv_state_tune` defaults to `--lr 1.0`
(`(1.0, 0.01, 10)` is the documented default schedule). Running it at `0.3` left loss stuck at 1.66 with
garbled output over 640 steps; at `1e-4` the same corpus reached 0.89 and produced usable text. That is
a factor of 3000, and it is the single largest mistake made in this project.

Muon is also available and is designed for exactly this shape:

```bash
rwkv_state_tune --optimizer muon --lr 0.02 --lr-final 0.002
```

Muon applies to each layer/head's 64×64 time-state matrix independently. **Adam and Muon learning
rates are not interchangeable.**

## Corpus format

Both trainers read the same shape:

```json
{"segments":[{"text":"System: ...\n\nUser: Draw a red circle.\n\nAssistant:","train":false},
             {"text":" <svg .../></svg>\n\n\u0000","train":true}]}
```

Three byte-level rules, each learned the hard way:

1. **The trained segment starts at the space after `Assistant:`** — at inference the prompt stops at
   the colon and the model must produce that space itself.
2. **The answer ends with `\n\n\u0000`** — `\u0000` encodes as token 0 (EOS). Without it the model
   finishes the answer and keeps writing the next turn's `User:` line.
3. **The System block must match inference byte for byte** — generate it with the plugin's
   `systemPrompt()` + `renderPrompt()`, never hand-write it. A state trained against a stand-in answers
   that stand-in and collapses once the real prompt arrives with a different tool catalog.

## What the training actually produced

Recorded from this project's runs, so you know what "working" looks like.

### tables

Verified at checkpoint-200 (half-way through training) with no parameter tuning:

```
input (TSV):
Region  Orders  Revenue
North   1840    128000
South   2105    141500
East    1520    133200

bare base model:
  <think>...I need to create a Markdown table...
  </think><tool_calls>[{"id":"chatcmpl-tool-...","type":"funct"
  (thinking derailed into a hallucinated tool_calls payload)

tables adapter:
  | Region | Orders | Revenue |
  | --- | --- | --- |
  | North | 1840 | 128000 |
  | South | 2105 | 141500 |
  | East | 1520 | 133200 |
  South has the highest Orders at 2,105; across all 3 rows the total is 5,540.
```

Three unseen tables also came back as valid Markdown tables (fruit sales, student scores, traffic) — though the 2.9B base model still made arithmetic slips in the summary sentence (e.g. `1840+2105+1520 = 5,465`, not `5,540`; below, Alice has 92 and the sum is 255, not Cara / 225):

```
| Name | Score | Grade |
| --- | --- | --- |
| Alice | 92 | A |
| Bob | 78 | B |
| Cara | 85 | A |
Cara has the highest Score at 85; across all 3 rows the total is 225.
```

That shows formatting generalisation (not memorisation of the training set), while also illustrating the 2.9B model's arithmetic limit.

### Loss is not a quality signal

| Run | Steps | Loss | Outcome |
|---|---|---:|---|
| 55 templates, adapter | 60 | 0.07 | answers "2+2?" with an SVG |
| svgrepo, state (lr 0.3) | 640 | 1.66 | garbled token soup |
| svgrepo, adapter | 800 | 0.71 | 8/8 on the capability probe |
| svgrepo, state (lr 1e-4) | 1200 | 0.89 | works |
| NekoQA, adapter | 800 | 0.76 | persona 4/4, answers 4/4 |
| NekoQA, state (lr 1e-4) | 1200 | 0.89 | same |

The 0.07 row is the warning: it looks like the best result and is the only one that never worked.

---

## Check the artifact before trusting it

Low loss does not mean the artifact works. Both failures seen in this project had loss under 1.0.

```bash
node scripts/health-check.ts --adapter svg --scales 0.1,0.3,0.5,1
node scripts/health-check.ts --state <state-id>
```

Three probes per mount — plain conversation, off-topic arithmetic, and the capability's own task. Only
a mount that answers all three is usable.

| Symptom | Cause | Fix |
|---|---|---|
| `emits EOS immediately` | training pushed it into a terminator | more varied data; lowering lr will not help |
| `answers off-topic with svg` | too strong at the default scale | lower `adapterScale`, or add data |

## Reproduce

```bash
# 1. build the corpus (above)
# 2. train (above)
# 3. check — must pass before it goes into a card
node --experimental-strip-types scripts/health-check.ts --adapter <id> --scales 1

# 4. point a capability card at it
#    { "id": "svg", "description": "Draw vector graphics as SVG.", "mount": { "adapterId": "<id>", "adapterScale": 1 } }
```

## License

| Dataset | License |
|---|---|
| svgrepo CC0 subset | CC0 |
| svgrepo Apache subset | Apache |
| svgrepo PD subset | Public Domain |
| svgrepo MIT subset | MIT |
| penfever/wikitables | Wikipedia content, CC BY-SA derived |
| liumindmind/NekoQA-10K | Apache-2.0 |

Training artifacts are fine for local use; if you redistribute them, cite the sources above.
