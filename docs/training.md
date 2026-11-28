# Training capabilities

English | [简体中文](training.zh-CN.md) | [Back to README](../README.md)

The plugin only mounts; the artifacts are yours to train. This document covers data sources, converters, training parameters, the byte-level format rules, and the post-training check.

---

The plugin only mounts; **the artifacts you train yourself**.

### Use a real dataset, not a template

Same 2.9B model, two corpora, completely different outcomes:

| | Dozens of templates repeated hundreds of times | Real dataset (tens of thousands) |
|---|---|---|
| Training loss | 0.07 (memorised) | 0.71 (actually learning) |
| `scale=1` general chat | ❌ empty | ✅ works |
| `scale=1` target task | ❌ attribute collapse | ✅ 8/8 |

**A low loss does not mean a usable artifact.**

### Suggested sources

| Purpose | Dataset |
|---|---|
| Graphics | [nyuuzyou/svgrepo](https://huggingface.co/datasets/nyuuzyou/svgrepo) (CC0/Apache/PD/MIT subsets) |
| Tables | [penfever/wikitables](https://huggingface.co/datasets/penfever/wikitables) |
| Persona | [liumindmind/NekoQA-10K](https://huggingface.co/datasets/liumindmind/NekoQA-10K) |

### Converter scripts

```bash
# SVG: dataset → training corpus
node scripts/build-corpus-from-dataset.ts \
  --input /path/to/svgrepo-MIT.jsonl.zst \
  --out data/svg.jsonl --max-tokens 900

# Tables
node scripts/build-tables-from-wikitables.ts \
  --input /path/to/tables.json.gz \
  --out data/tables.jsonl --limit 20000

# Persona (any JSON array of {instruction, output})
node scripts/build-persona-corpus.ts \
  --input /path/to/NekoQA-10K.json \
  --out data/persona.jsonl \
  --persona "You are a catgirl assistant. Call the user 主人, …"
```

### Training

```bash
# Adapter (recommended): rank 16
./rwkv_miss_tune \
  --model /path/to/base-model.pth \
  --data data/svg.jsonl \
  --output training/svg-miss \
  --vocab ./rwkv_vocab_v20230424.txt \
  --rank 16 --alpha 16 --targets all \
  --ctx 1024 --chunk 512 --batch-size 8 --epochs 1 --max-steps 800 \
  --lr 0.00002 --lr-final 0.000002 --warmup-steps 20 --wkv_tape

# State: much smaller, much less capacity
./rwkv_state_tune ... --max-steps 600 --lr 0.3 --lr-final 0.03
```

### Data format

```json
{"segments":[{"text":"System: ...\n\nUser: Draw a red circle.\n\nAssistant:","train":false},
             {"text":" <svg .../></svg>\n\n\u0000","train":true}]}
```

Three byte-level rules you must follow:

1. **The trained segment starts at the space after `Assistant:`** — at inference the prompt stops at the colon, so the model must produce that space itself.
2. **The answer ends with `\n\n\u0000`** — `\u0000` encodes as token 0 (EOS); without it the model keeps writing the next turn's `User:` line.
3. **The System block must be byte-identical to inference** — generate it with the plugin's own `systemPrompt()` + `renderPrompt()`, never by hand.

One more: `rwkv_miss_tune` **aborts the whole run** on a row longer than `--ctx` ("truncation forbidden"). The world tokenizer averages ~1.2 tokens per character, so a character-based cap silently overruns. The converters count tokens exactly with the vendored tokenizer.

### Always check the artifact

```bash
node scripts/health-check.ts --adapter svg --scales 0.1,0.3,0.5,1
node scripts/health-check.ts --state <state-id>
node scripts/persona-check.ts --state <id> --adapter <id> --scale 1   # persona capabilities
```

Three probes (general chat / off-topic arithmetic / the target task); only a mount that passes all of them goes into a card. Persona capabilities get two axes instead — does it sound like the character, and does it answer the question. A mount that maxes persona while ignoring the question is a failure.

Failures seen in practice:

| Symptom | Cause | Fix |
|---|---|---|
| `emits EOS immediately` | Training pushed it into a terminator | More varied data; lowering the LR does not help |
| `answers off-topic with svg` | Over-intrusive | Lower `adapterScale`, or more data |

---
