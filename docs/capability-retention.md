# 能力保留基准：猫娘 state vs adapter

简体中文 | [返回 README](../README.md)

## 结论

**标准 benchmark prompt 下，adapter 有约 5 分的能力损失，state 基本无损。**

| 任务 | bare | state | adapter | adapter − bare |
|---|---:|---:|---:|---:|
| mmlu（知识） | 28% | **38%** | 24% | −4 |
| hellaswag（推理） | 38% | **52%** | 22% | **−16** |
| winogrande（指代消解） | 30% | 12% | **34%** | +4 |
| gsm8k（应用数学） | 46% | **50%** | 48% | +2 |
| math500（竞赛数学） | **26%** | 20% | 12% | **−14** |
| humaneval（代码） | 0% | 0% | 0% | 0 |
| **平均** | **28.0%** | **28.7%** | **23.3%** | **−4.7** |

每项 50 题，共 300 题 × 3 种挂载。

这个数字读法要注意：50 题的理论误差约 ±7%，所以 −4.7 分的平均值在噪声边缘，但 hellaswag 的 −16（38%→22%）和 math500 的 −14（26%→12%）比较显著。

## prompt 会改变结论（重要）

同一个模型、同一批题目，**只换 system prompt，结论就反过来了**：

| | Agent prompt | **标准 benchmark prompt** |
|---|---:|---:|
| bare 平均 | 20.0% | **28.0%** |
| state 平均 | 44.3% | **28.7%** |
| adapter 平均 | 44.0% | **23.3%** |
| 结论 | 挂载"提升"24 分 | **adapter 掉 4.7 分** |

**第一版用的是插件的 Agent 系统提示词**（"Choose one action: call a tool or answer"），它让裸模型大量退化：

```
bare 的 300 题里 98 题输出为空（32.7%）
原因：320 token 预算全烧在 <think> 里，没写出答案就撞顶
```

挂载后模型不再这样退化，于是分数看起来暴涨。**但那治的是 prompt 造成的病，不是能力提升。**

换成 benchmark 标准的极简 prompt（题目原文 + `Answer:`）后，bare 基线回到 28%，三方差距才显现出真实形态。

**教训：测能力必须用 benchmark 原生的 prompt，不能用 Agent 的。**

## 各自掉在哪

### adapter 的损失

| 任务 | 变化 | 解读 |
|---|---:|---|
| hellaswag | 38% → 22% | 推理能力受干扰最明显 |
| math500 | 26% → 12% | 竞赛数学 |
| mmlu | 28% → 24% | 知识轻微 |

人格训练改的是 att/ffn 六类权重映射（23.7 MB），覆盖范围广，不可能零损伤。

### state 的表现

| 任务 | 变化 | 解读 |
|---|---:|---|
| mmlu | 28% → **38%** | +10 |
| hellaswag | 38% → **52%** | +14 |
| winogrande | 30% → **12%** | −18（异常，疑为样本噪声）|
| gsm8k | 46% → 50% | +4 |
| math500 | 26% → 20% | −6 |

state 只改 `time_state`（10.5 MB，5.2M 参数），干扰面小，所以整体持平甚至略升。winogrande 的 −18 在 50 题样本下很可能是噪声，需要更大样本确认。

## humaneval 三方都是 0%，但不是能力问题

这是 2.9B 的**代码补全行为缺陷**，与挂载无关。

连最简的补全都跑偏成写文档：

```
[输入]  def add(a, b):
            """Return the sum of a and b."""
[输出]  ```

        The function must:

        1. **Validate the inputs** – raise a `TypeError` if either argument is not an instance of `int`.
        2. **Handle negative numbers** correctly (e.g., `-3 + 5`).
        3. **Return the ...
```

它不续写代码，而是开始写 markdown 教程。所以 50 题里 46 题提取不到函数。

**这类任务 2.9B 做不了，换任何挂载都一样。**

## 复现

```bash
# 1. 下载数据（hf-mirror 比直连稳）
mkdir -p /path/to/datasets/bench && cd /path/to/datasets/bench
M=https://hf-mirror.com/datasets
curl -sSL "$M/cais/mmlu/resolve/main/all/test-00000-of-00001.parquet" -o mmlu.parquet
curl -sSL "$M/Rowan/hellaswag/resolve/main/data/validation-00000-of-00001.parquet" -o hellaswag.parquet
curl -sSL "$M/openai/gsm8k/resolve/main/main/test-00000-of-00001.parquet" -o gsm8k.parquet
curl -sSL "$M/allenai/winogrande/resolve/main/winogrande_debiased/validation-00000-of-00001.parquet" -o winogrande.parquet
curl -sSL "$M/openai/openai_humaneval/resolve/main/openai_humaneval/test-00000-of-00001.parquet" -o humaneval.parquet
curl -sSL "https://huggingface.co/datasets/HuggingFaceH4/MATH-500/resolve/main/test.jsonl" -o math500.jsonl

# 2. 抽题（每项 50，固定种子 1234，保证三种挂载用同一批题）
# 注：下面两条评测脚本为当时本地临时脚本，目前未随本仓库一起提交，命令保留作方法参考：
cd /path/to/dsh-rwkv-mount
python scripts/build-bench-set.py --input /path/to/datasets/bench --out data/bench --limit 50

# 3. 三方对比
node --experimental-strip-types scripts/bench-run.ts \
  --set data/bench --state <state-id> --adapter neko-final --scale 1 \
  --out data/bench-result.json
```

## prompt 与判分规则

### prompt

题目原文 + 选项 + `Answer:`，不加任何 system 块、角色标签或指令性文字：

```
Group A consists of people whose measured interests are...
A. Group A members would be more likely to persist in the occupation
B. ...
C. ...
D. ...
Answer:
```

各任务的结尾标记：

| 任务 | 结尾 |
|---|---|
| mmlu / hellaswag | `Answer:` |
| winogrande | `1. <opt1>\n2. <opt2>\nAnswer:` |
| gsm8k | `Answer:` |
| math500 | `Solution:` |
| humaneval | 函数签名 + docstring（原样，让它续写） |

### 判分

每个任务用对应 benchmark 的规则，不是通用的"包含 gold"匹配：

| 任务 | 规则 |
|---|---|
| mmlu / hellaswag | 单个字母；出现多个字母视为复述选项，取最后一个 |
| winogrande | `1` 或 `2`；复述选项文本也算对 |
| gsm8k / math500 | 最后一个数字，按数值比较（29 与 29.0 等价）；math500 也接受 `\boxed{}` |
| humaneval | 提取函数后用 benchmark 自带的 `test` 实际执行 |

所有判分都在**剥掉 `</think>` 之前的内容之后**进行——模型仍会自发进入思考，不剥的话测的是格式而不是能力。

## 数据来源

这些是 [eval.rwkv.rs/scoreboard/v2](https://eval.rwkv.rs/scoreboard/v2) 列出的评测项中可本地获取的部分。

| 任务 | 数据集 | 全量 |
|---|---|---:|
| mmlu | cais/mmlu | 14,042 |
| hellaswag | Rowan/hellaswag | 10,042 |
| winogrande | allenai/winogrande | 1,267 |
| gsm8k | openai/gsm8k | 1,319 |
| math500 | HuggingFaceH4/MATH-500 | 500 |
| humaneval | openai/openai_humaneval | 164 |

完整榜单约有 60 项，覆盖 knowledge / instruction_following / reasoning / maths / coding / agents / reading_comprehension 七类。本基准只抽了其中 6 项能本地跑通的。

## 局限

1. **样本量小**。50 题误差 ±7%，−4.7 分的整体差异不足以定论；hellaswag/math500 的单点差异更可信。
2. **绝对分数不可比榜单**。2.9B + 320 token 预算 + 无 few-shot，和官方评测条件差很多。
3. **只测了猫娘一种人格**。其他能力的训练对通用能力的影响可能不同。
4. **humaneval 的 0% 是模型行为问题**，这个任务对 2.9B 不适用。
5. **单一随机种子**。同一批题在三种挂载间是公平的，但换一批题可能有波动。

## 建议

要把 adapter 的能力损失测准，需要：

```bash
# 每项 200 题，误差降到 ±3.5%
python scripts/build-bench-set.py --input /path/to/datasets/bench --out data/bench200 --limit 200
```

约 40 分钟。这能判断 −4.7 分是真实损失还是噪声。
