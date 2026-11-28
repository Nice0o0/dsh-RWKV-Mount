# 用真实数据集训练能力

上一轮用 55 条手写模板训出的 state/adapter 全部失败：loss 降到 0.07，但产物要么立即 EOS，要么 scale=1 时问「2+2」也回 SVG。根因是**语料太小**，模型在记忆而不是学习。

这一轮改用 HuggingFace 上的公开数据集。

## 数据来源

### SVG：nyuuzyou/svgrepo

| | |
|---|---|
| 地址 | https://huggingface.co/datasets/nyuuzyou/svgrepo |
| 内容 | SVGRepo 图标库，按许可证分文件，每条含 `title` + `svg_content` |
| 下载体积 | CC0 5.4 MB / Apache 5.4 MB / PD 18 MB / MIT 15 MB（zst）|
| 原始行数 | CC0 11,354 / Apache 17,783 / PD 42,257 / MIT 62,274 = **133,668** |

只用了 CC0、Apache、PD、MIT 四个宽松许可证子集，**没有**用 CC_NC / GPL / Logo 等受限许可。

### 表格：penfever/wikitables

| | |
|---|---|
| 地址 | https://huggingface.co/datasets/penfever/wikitables |
| 内容 | 维基百科表格，每条含 `tableData` 二维单元格数组 + 页面/章节标题 |
| 下载体积 | 1.9 GB（gzip 的单个 JSON 数组）|
| 可用行数 | 扫描 68,715 张表，保留 20,000 张同类结构 |

## 转换脚本

### SVG

```bash
# 1. 下载（走代理）
export https_proxy=http://127.0.0.1:7890
for lic in cc0 Apache PD MIT; do
  curl -sSL "https://huggingface.co/datasets/nyuuzyou/svgrepo/resolve/main/svgrepo-${lic}.jsonl.zst" \
    -o "G:/datasets/svgrepo/${lic}.jsonl.zst"
done

# 2. 转成训练语料
cd G:/dsh-rwkv-esaygo/dsh-rwkv-mount
for lic in cc0 Apache PD MIT; do
  node --experimental-strip-types scripts/build-corpus-from-dataset.ts \
    --input "G:/datasets/svgrepo/${lic}.jsonl.zst" \
    --out "data/p2-${lic}.jsonl" --limit 30000 --max-tokens 900
done
cat data/p2-*.jsonl > data/svg-real2.jsonl   # 67,831 条
```

### 表格

```bash
export https_proxy=http://127.0.0.1:7890
curl -sSL "https://huggingface.co/datasets/penfever/wikitables/resolve/main/tables.json.gz" \
  -o "G:/datasets/wikitables/tables.json.gz"

cd G:/dsh-rwkv-esaygo/dsh-rwkv-mount
node --experimental-strip-types scripts/build-tables-from-wikitables.ts \
  --input "G:/datasets/wikitables/tables.json.gz" \
  --out data/tables-real.jsonl --limit 20000
```

## 数据过滤规则

两个脚本都在转换时做过滤，不是什么都收。

### SVG

| 拒绝原因 | 数量（PD 子集为例）|
|---|---|
| 超过 token 预算 | 见下 |
| 含 `<image>`（位图）| — |
| 含 `<script>` | — |
| 含 `<foreignObject>` | — |
| 不是单一 `<svg>` 根 | — |
| 属性格式损坏 | — |

同时做无损规范化：剥掉 XML 声明、注释、`<title>`/`<desc>`（和 prompt 重复），压掉元素间空白，让模型学「一行紧凑 SVG」。

### 表格

拒绝：行数 < 3、列数 > 7、行数 > 12、列数不齐（取众数宽度后丢弃异常行）、**表头有空列但该列有数据**（说明真实表头在表外，编 `Column N` 会教模型输出无意义表头）。

**结论句的坑**（都踩过并修了）：
- `1929 leads on 1929` —— 把年份列当数值列聚合 → 加年份检测，整列都是 1000–2100 的 4 位数就视为标签
- `Column 1` 表头 —— 首行是空跨列单元格，真表头缺失 → 直接拒绝这类表

## Token 预算（关键）

`rwkv_miss_tune` 遇到超过 `--ctx` 的行会**直接中止整个训练**：

```
rwkv_miss_tune: Training row exceeds ctx; use a longer context bucket (truncation forbidden)
```

而世界分词器约 **1.2 token/字符**，用字符数设上限会静默超限。实测：

| 上限设置 | 结果 |
|---|---|
| `--max-chars 1800` | 25% 的行超 1024 token，训练崩溃 |
| **精确 token 计数 + `--max-tokens 900`** | 全部合规 |

所以生成器直接用 vendored 分词器精确计数，不用估算。

## 训练配置

```bash
# SVG adapter
./rwkv_miss_tune.exe \
  --model G:/models/rwkv7-2.9b/rwkv7-g1l-2.9b-20261031-ctx34304.pth \
  --data G:/dsh-rwkv-esaygo/dsh-rwkv-mount/data/svg-real2.jsonl \
  --output G:/dsh-rwkv-esaygo/training/svg-real-miss \
  --vocab ./rwkv_vocab_v20230424.txt --rank 16 --alpha 16 --targets all \
  --ctx 1024 --chunk 512 --batch-size 8 --epochs 1 --max-steps 800 \
  --lr 0.00005 --lr-final 0.000005 --warmup-steps 20 --wkv_tape --save-every 200

# tables adapter 同上，只换 --data / --output
```

## 早期验证结果（重要）

### tables：完整成功

用 **checkpoint-200**（训练刚到一半）验证，未调任何参数：

```
输入（TSV）：
Region  Orders  Revenue
North   1840    128000
South   2105    141500
East    1520    133200

bare 基模输出：
  <think>...I need to create a Markdown table...
  </think><tool_calls>[{"id":"chatcmpl-tool-...","type":"funct"
  ❌ 进入思考后幻觉出一个 tool_calls JSON，完全跑偏

tables adapter 输出：
  | Region | Orders | Revenue |
  | --- | --- | --- |
  | North | 1840 | 128000 |
  | South | 2105 | 141500 |
  | East | 1520 | 133200 |
  South has the highest Orders at 2,105; across all 3 rows the total is 5,540.
  ✅ 完美
```

**换三张未见过的表格全部正确**（水果销量 / 学生成绩 / 网站流量），包括正确的最大值判断：

```
| Name | Score | Grade |
| --- | --- | --- |
| Alice | 92 | A |
| Bob | 78 | B |
| Cara | 85 | A |
Cara has the highest Score at 85; across all 3 rows the total is 225.
```

这是真实泛化，不是记忆训练集。

### 最终产物体检（loss 0.003）

```
### adapter tables-final @ scale 1
  plain       ok   "Hello."
  off-topic   ok   "2+2 equals 4."
  capability  FAIL no svg on capability probe   ← 预期，这是 tables adapter
```

**scale=1 时通用对话和算术能力完整保留**——这正是 55 样本版本做不到的。

### SVG：最终 8/8

```bash
node scripts/build-corpus-from-dataset.ts ...   # 67,831 条
./rwkv_miss_tune.exe ... --max-steps 800 --lr 0.00002 --lr-final 0.000002
# → loss 1.16 → 0.71
```

验收（8 个任务，其中温度计/放大镜/纸飞机/盾牌不在训练集里）：

```
svg-final @ scale 1
  OK   Draw a red circle.
  OK   Draw a blue square.
  OK   Draw a simple house.
  OK   Draw a cat face.
  OK   Draw a thermometer.
  OK   Draw a magnifying glass.
  OK   Draw a paper plane.
  OK   Draw a shield outline.
  SVG: 8/8
```

**8/8 全通过，包括训练集外的形状。** 对照 `tables-final` 在同一批任务是 0/8——它不该会画 SVG，这恰好证明两个 adapter 互不干扰、各司其职。

### 通用能力未受损（关键）

```
### adapter svg-final @ scale 1
  plain       ok   "Hi, I'm an AI and cannot speak."
  off-topic   ok   "2+2 is 4."
  capability  ok   <svg ...>

### adapter tables-final @ scale 1
  plain       ok   "Hello."
  off-topic   ok   "2+2 equals 4."
  capability  FAIL no svg on capability probe   ← 预期，tables adapter 不做 SVG
```

**scale=1 时通用对话和算术都正常**，这正是 55 样本版本做不到的（那时 scale=1 直接返回空，或问算术回 SVG）。

### 训练曲线对比

| | SVG | tables |
|---|---|---|
| 语料 | 67,831 条 | 20,000 条 |
| 最终 loss | 0.71 | 0.003 |
| 收敛难度 | 高（图形结构复杂）| 低（表格是模板化输出）|
| 最终质量 | 8/8 | 表格+结论全对 |

tables 的 loss 0.003 略有过拟合迹象，但泛化到未见表格仍然正确，可接受。

## 与上一轮的对比

| | 55 样本模板 | 真实数据集 |
|---|---|---|
| 不同样本数 | 55（重复 300 次）| 67,831（SVG）/ 20,000（tables）|
| 训练 loss | 0.07 | 1.2–1.7（更高但更健康）|
| scale=1 通用对话 | ❌ 空 | ✅ 有输出 |
| scale=1 离题提问 | ❌ 回 SVG | ⚠️ `2 2;`（退化）|
| 结论 | 记忆 | 学习中 |

**loss 变高不是倒退。** 55 样本的 0.07 是背下了答案；真实数据的 1.2 是在真正的分布上学习。

## 复现完整流程

```bash
cd G:/dsh-rwkv-esaygo/dsh-rwkv-mount

# 1. 生成语料（见上文）
# 2. 训练（见上文）
# 3. 体检 —— 必须过，否则不要挂
node --experimental-strip-types scripts/health-check.ts \
  --adapter svg-real --scales 0.1,0.3,0.5,1

# 4. 写进能力卡
#    { "id": "svg", "mount": { "adapterId": "svg-real", "adapterScale": <体检通过的 scale> } }
```

## 许可证

| 数据集 | 许可 |
|---|---|
| svgrepo CC0 子集 | CC0 |
| svgrepo Apache 子集 | Apache |
| svgrepo PD 子集 | Public Domain |
| svgrepo MIT 子集 | MIT |
| penfever/wikitables | 维基百科内容，CC BY-SA 派生 |

训练产物用于本地实验没有问题；若对外分发，需按上表标注来源。
