# 训练能力文件

[English](training.md) | 简体中文 | [返回 README](../README.zh-CN.md)

插件只负责挂载，能力文件要自己训。这份文档覆盖数据来源、转换脚本、训练参数、字节级格式要求和训练后体检。

---

插件只负责挂载，**能力文件要自己训**。

### 用真实数据集，不要用模板

同样是小模型的 2.9B，两种语料训出来的结果完全不同：

| | 几十条模板重复几百次 | 真实数据集（数万条）|
|---|---|---|
| 训练 loss | 0.07（背下来了）| 0.71（真的在学）|
| `scale=1` 通用对话 | ❌ 返回空 | ✅ 正常 |
| `scale=1` 目标任务 | ❌ 属性塌缩 | ✅ 8/8 |

**loss 低不代表产物可用。**

### 推荐数据源

| 用途 | 数据集 |
|---|---|
| 图形 | [nyuuzyou/svgrepo](https://huggingface.co/datasets/nyuuzyou/svgrepo)（取 CC0/Apache/PD/MIT 子集）|
| 表格 | [penfever/wikitables](https://huggingface.co/datasets/penfever/wikitables) |
| 人格 | [liumindmind/NekoQA-10K](https://huggingface.co/datasets/liumindmind/NekoQA-10K) |

### 转换脚本

```bash
# SVG：数据集 → 训练语料
node scripts/build-corpus-from-dataset.ts \
  --input /path/to/svgrepo-MIT.jsonl.zst \
  --out data/svg.jsonl --max-tokens 900

# 表格
node scripts/build-tables-from-wikitables.ts \
  --input /path/to/tables.json.gz \
  --out data/tables.jsonl --limit 20000

# 人格（{instruction, output} 形状的 JSON 数组）
node scripts/build-persona-corpus.ts \
  --input /path/to/NekoQA-10K.json \
  --out data/persona.jsonl \
  --persona "You are a catgirl assistant. Call the user 主人, …"
```

### 训练

```bash
# adapter（推荐）：rank 16
./rwkv_miss_tune \
  --model /path/to/base-model.pth \
  --data data/svg.jsonl \
  --output training/svg-miss \
  --vocab ./rwkv_vocab_v20230424.txt \
  --rank 16 --alpha 16 --targets all \
  --ctx 1024 --chunk 512 --batch-size 8 --epochs 1 --max-steps 800 \
  --lr 0.00002 --lr-final 0.000002 --warmup-steps 20 --wkv_tape

# state：体积小得多，但表达容量有限
./rwkv_state_tune ... --max-steps 600 --lr 0.3 --lr-final 0.03
```

### 数据格式

```json
{"segments":[{"text":"System: ...\n\nUser: Draw a red circle.\n\nAssistant:","train":false},
             {"text":" <svg .../></svg>\n\n\u0000","train":true}]}
```

三条必须遵守的字节规则：

1. **训练段从 `Assistant:` 后的空格开始** —— 推理时 prompt 停在冒号，空格要模型自己生成
2. **答案以 `\n\n\u0000` 结尾** —— `\u0000` 编码为 token 0（EOS），否则模型答完会续写下一轮 `User:`
3. **System 块必须与推理时逐字节一致** —— 用插件的 `systemPrompt()` + `renderPrompt()` 生成，别手写

还有一条：`rwkv_miss_tune` 遇到超过 `--ctx` 的行会**直接中止整个训练**（truncation forbidden），世界分词器约 1.2 token/字符，用字符数估上限会静默超限。转换脚本都用 vendored 分词器精确计数。

### 训完必须体检

```bash
node scripts/health-check.ts --adapter svg --scales 0.1,0.3,0.5,1
node scripts/health-check.ts --state <state-id>
node scripts/persona-check.ts --state <id> --adapter <id> --scale 1   # 人格类能力
```

三个探针（通用对话 / 离题算术 / 本行任务），**全部通过**才写进能力卡。人格类能力另有两个轴：像不像角色、有没有回答问题——只像角色不回答问题的挂载是失败。

实测过的失败：

| 症状 | 原因 | 处置 |
|---|---|---|
| `emits EOS immediately` | 训练把它推成了终止器 | 扩数据重训，降低 lr 无用 |
| `answers off-topic with svg` | 过度侵入 | 降 `adapterScale`，或扩数据 |

---
