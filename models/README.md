# 预训练能力文件

本目录是**开箱即用**的能力包：直接把 `capabilities.json` 填进插件的 `catalogPath` 就能跑，不用自己训练。

## 当前文件

只保留在用的三个 adapter。旧基模（g1l）的产物在 `legacy-g1l/`，见下方。

| 文件 | 大小 | 类型 | 基模 | 用途 |
|---|---|---|---|---|
| `neko-adapter-g1m.pth` | 23.7 MB | MiSS adapter | **g1m 2.9B** | 猫娘人格 |
| `svg-adapter-g1m.pth` | 23.7 MB | MiSS adapter | **g1m 2.9B** | 画 SVG |
| `neko-adapter-72b.pth` | 37.8 MB | MiSS adapter | **g1m 7.2B** | 猫娘人格 |
| `capabilities.json` | — | 能力卡 | — | 2.9B 的挂载配置（neko + svg）|
| `capabilities-72b.json` | — | 能力卡 | — | 7.2B 的挂载配置（neko）|

## legacy-g1l/

训练在 `rwkv7-g1l-2.9b-20261031-ctx34304` 上的旧产物，只为这个基模保留：

| 文件 | 大小 | 类型 | 用途 |
|---|---|---|---|
| `neko-adapter.pth` | 23.7 MB | MiSS adapter | 猫娘人格 |
| `neko-state.pth` | 10.5 MB | state | 猫娘人格（state 形式，见下方实测）|
| `svg-adapter.pth` | 23.7 MB | MiSS adapter | 画 SVG（输出不稳定）|
| `tables-adapter.pth` | 23.7 MB | MiSS adapter | Markdown 表格（数据集有缺陷）|

## 绑定关系（重要）

adapter 只在**训练它的那个基模**上有效。manifest 里带 `base_fingerprint`，挂到别的基模上服务端会在推理时返回 400：

```
{"error":"MiSS target incompatible with base model dimensions"}
```

注意注册（`POST /v1/adapters`）**不会**报错，要等到第一次真正生成才暴露。

| 基模 | 指纹前缀 | 可用的 adapter |
|---|---|---|
| `rwkv7-g1m-2.9b-20261130-ctx65536` | `1125ce1b…` | neko-adapter-g1m、svg-adapter-g1m |
| `rwkv7-g1m-7.2b-w8a16`（量化） | `a826471d…` | neko-adapter-72b |
| `rwkv7-g1l-2.9b-20261031-ctx34304` | `0e6015bc…` | legacy-g1l/ 下的四个 |

7.2B 的量化版在 `.rwkvq.source.json` 里记录了源 BF16 的 SHA256，而 adapter 的 manifest 用的正是同一个值，所以量化模型和 BF16 训练的 adapter 能对上。

state 只校验结构（层数、形状、dtype），挂到同架构的其他 2.9B 上不会报错，但**效果会变差**——
它没绑定权重指纹，这是 RWKV state 的已知风险。

## g1m 重训的实测结果

在 g1m 2.9B 上用 `lr=1e-5`（adapter）/ `1e-4`（state）跑了 1200 步，同一份 NekoQA 数据：

| | 人格（4 条探针）| 通用能力（5 条探针）|
|---|---|---|
| **neko-adapter-g1m（step-200）** | **4/4** | **5/5** |
| neko state（全部 checkpoint） | **1/4** | 5/5 |
| g1l 旧 adapter | 4/4 | 23.3%（-4.7 点）|

**结论：用 adapter，不要用 state。** state 在 g1m 上人格只有 1/4，因为它改的是初始状态而不是逐层映射——模型知道"现在是猫娘语境"，但说不上来该用什么语气。它 best 的 checkpoint 也只覆盖「主人」一个标记。

**训练步数不是越多越好。** step-200 是人格最优点（4/4），继续训练到 1100 步反而掉到 2/4，而 loss 从 1.37 一路降到 0.83。loss 下降在本任务里表示模型在拟合语料的表层统计，不是在学人格映射。选 checkpoint 要看行为探针，不要看 loss。

## g1m 7.2B 的实测结果

12 GB 显存装不下 7.2B 的 BF16 权重（14.4 GB），所以走 RWKV-PEFT 的 NF4 加载路径（`--quant nf4`）：冻结的基模以 4 bit 常驻，只训练 MiSS 的 D 矩阵。

| | 人格（5 条探针）| 通用能力（7 条探针）|
|---|---|---|
| **neko-adapter-72b（step-250）** | **3/5** | **7/7** |
| g1m 2.9B（step-200） | 4/4（4 条探针）| 5/5（5 条探针）|

**7.2B 的性价比明显更低**：训练慢 16 倍（每优化步 38.5 秒 vs 5.5 秒），人格覆盖没有更好，通用能力确实更强。唯一一条稳定失败的是「你喜欢我吗」——它会退到基模的 AI 免责声明，因为 NekoQA 里没有这类自指提问的样本。

两个运行细节值得记下来：

- **`epoch_steps` 的单位是 training batch，不是优化步。** 配 `--accumulate_grad_batches 32` 时，`--epoch_steps 400` 只等于 12.5 个优化步，第一次训练因此在 26 步就结束了。
- **`train.py` 不支持断点续训**（`trainer.fit()` 不带 `ckpt_path`）。续训靠新加的 `--init_adapter <ckpt>` 加载可训练张量，优化器状态从头开始。

## 更换基模

换基模（7.2B / 13.3B / 其他 checkpoint）需要重新训练。7.2B 走 NF4 路径可以在 12 GB 上训练（实测峰值约 7.6 GB），代价是每步 38.5 秒。

## 使用

### 1. 启动推理服务（RWKV-Infer4CUDA）

从 **[RWKV-Infer4CUDA Releases](https://github.com/Nice0o0/RWKV-Infer4CUDA/releases)** 下载对应平台预编译包并解压（自带 `rwkv_infer_server`、词表与 CUDA 运行时库，无需编译；`rwkv_lightning_cuda` 同样完全兼容）。以 **g1m 2.9B** 为例：

```bash
RWKV_CUDA_GRAPH=1 ./rwkv_infer_server \
  --model-path /path/to/rwkv7-g1m-2.9b-20261130-ctx65536.pth \
  --vocab-path ./rwkv_vocab_v20230424.txt \
  --host 127.0.0.1 --port 8000
```

（Windows PowerShell 下为 `$env:RWKV_CUDA_GRAPH = "1"; .\rwkv_infer_server.exe --model-path ... --vocab-path .\rwkv_vocab_v20230424.txt --host 127.0.0.1 --port 8000`；支持 `.pth` 和 `rwkv_quantize` 生成的 `.rwkvq` 量化权重。）

> **非 NVIDIA 显卡**：`RWKV-Infer4CUDA` 仅支持 NVIDIA CUDA；非 N 卡（如 AMD GPU / ROCm）请改用上游 **[rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)** 作为推理后端（`-DRWKV_GPU_BACKEND=HIP` 从源码构建，详见上游 [HIP 文档](https://github.com/Alic-Li/rwkv_lightning_cuda/blob/main/hip/doc/README.zh-CN.md)），启动后的接口与下方注册命令完全一致。

### 2. 注册能力文件

**g1m 2.9B**（与 `models/capabilities.json` 对应）：

```bash
for pair in "neko-g1m:neko-adapter-g1m.pth" "svg-g1m:svg-adapter-g1m.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" \
    -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/models/$file\"}"
done
```

**g1m 7.2B**（与 `models/capabilities-72b.json` 对应）：

```bash
curl -X POST "http://127.0.0.1:8000/v1/adapters" \
  -H "Content-Type: application/json" \
  -d "{\"adapter_id\":\"neko-72b\",\"path\":\"$(pwd)/models/neko-adapter-72b.pth\"}"
```

若使用旧版 **g1l 2.9B**，从 `models/legacy-g1l/` 注册：

```bash
for pair in "neko:neko-adapter.pth" "svg:svg-adapter.pth" "tables:tables-adapter.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" \
    -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/models/legacy-g1l/$file\"}"
done

# 旧版 state（上传，拿到返回的 state_id）
curl -X POST "http://127.0.0.1:8000/v1/state/upload" \
  -F "file=@models/legacy-g1l/neko-state.pth" --output state-upload.json
# → {"state_id":"neko-state-01a22328-...", ...}
```

### 3. 配置插件

在 DSH **设置 → RWKV Mount** 里：

| 字段 | 值 |
|---|---|
| 服务地址 | `http://127.0.0.1:8000` |
| 上游模型 ID | `/v1/models` 返回的 id |
| **catalogPath** | 本目录 `capabilities.json`（2.9B）或 `capabilities-72b.json`（7.2B）的绝对路径 |

保存后发一条「你好」，应该能在 **RWKV Mount** 标签页看到路由结果。

## 能力说明（含旧版 g1l 历史记录）

### 猫娘（现行 `neko-adapter-g1m` / `neko-adapter-72b`；旧版 g1l `legacy-g1l/neko-*`）

训练数据：[NekoQA-10K](https://huggingface.co/datasets/liumindmind/NekoQA-10K)（10,066 条中文猫娘 QA，Apache-2.0）。

效果：

```
Input:  主人你回来啦
Output: 呜哇！主人回来了喵~宝宝好开心呀！(摇尾巴) 主人是不是去很远的地方了？
        宝宝想你想得都快要睡不着觉了喵~ 主人身上有什么味道吗？...
```

> **仅适用于旧版 g1l 2.9B 的历史对比**（g1m 请直接用 adapter，见上方「g1m 重训的实测结果」）：

| g1l 2.9B 旧版 | 体积 | 人格 | 通用能力 |
|---|---|---|---|
| `legacy-g1l/neko-adapter.pth` | 23.7 MB | 4/4 | 有约 5 分损失 |
| `legacy-g1l/neko-state.pth` | 10.5 MB | 4/4 | 基本无损 |

**g1l 通用能力的数据来自[能力保留基准](../docs/capability-retention.md)**：300 题跨 6 项 benchmark，
adapter 平均 23.3%、state 28.7%、裸基模 28.0%。adapter 掉分主要在推理（hellaswag 38%→22%）和数学（math500 26%→12%）。
仅在仍使用旧版 g1l 基模且更看重通用能力时，可优先用 `legacy-g1l/neko-state.pth`；在现行 g1m 上应使用 `neko-adapter-g1m.pth`。

> 想同时挂两个？服务端一次只支持一个 adapter，但可以挂 state + adapter 组合。
> 实测独立训练的 state + adapter 叠加效果反而更差（5/5 → 2/5），不建议。

### SVG（现行 `svg-adapter-g1m`；旧版 `legacy-g1l/svg-adapter.pth`）

训练数据：[svgrepo](https://huggingface.co/datasets/nyuuzyou/svgrepo) 的 CC0/Apache/PD/MIT 子集（67,831 条）。

```
Input:  Draw a red circle.
Output: <svg width="800" height="800" viewBox="0 0 24 24" ...><path d="M12 2a9 9 ..."/></svg>
```

在基础形状探针上可达 8/8（含训练集外的形状）；旧版 g1l 产物在复杂提示词下输出不如 g1m 稳定。

**局限**：语义理解有限。训练时见过的形状能画对，没见过的可能给出无关图标——
这是 2.9B 的模型能力上限，不是挂载问题。

### 表格（旧版 `legacy-g1l/tables-adapter.pth`）

训练数据：[wikitables](https://huggingface.co/datasets/penfever/wikitables)（20,000 张维基表格，仅归档在 `legacy-g1l/`，未随 g1m 重训）。

```
Input:  Turn this into a table: a,1;b,2;c,3
Output: | a,1;b,2;c,3 | a | 1 |
        | --- | --- | --- |
        |  |  |  |
        a,1;b,2;c,3 has the highest 1 at 3; across all 2 rows the total is 5.
```

训练 loss 0.003，但受原始语料清洗缺陷影响，输入格式不规范时容易拆错列。
用标准的 TSV 或「列名 + 数据行」格式效果最好。

## 校验和

与 [`SHA256SUMS`](SHA256SUMS) 一致：

```
# Current: g1m 2.9B and g1m 7.2B
ade6bac6234546b603b1e7e42e77cf2c706f3d737173f177c999dc13c5d8e60e  neko-adapter-g1m.pth
ba7b9572e02498570b36ecc2c0e1a74a644c8f1523cda618ea51ebfe41f6ff3b  svg-adapter-g1m.pth
0fff35c5bc8597191ff6293333e975795f77a4f2086e659b3ca2d13a281dade2  neko-adapter-72b.pth

# Legacy: trained on g1l 2.9B, kept for that base only
36fee0a0c90cfba7011277d4e17592fbd0eb1913c792df05d25085ad6d6c6de7  legacy-g1l/neko-adapter.pth
374d70dc106e55d1084265a5ef2768d01b826e5ab00d5360b0e7bfeffc0c5310  legacy-g1l/neko-state.pth
b40ea68782055e9975c5968bc88ab741dca76edab96152519c31f08cb6ca22cd  legacy-g1l/svg-adapter.pth
67ec7c1158cdf5706282da7a254826ceecd6be83e956f9519bcac99b341b2653  legacy-g1l/tables-adapter.pth
```

## 重新训练

`RWKV-Infer4CUDA` 是纯推理引擎，不含训练工具；重新训练使用上游 [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda) 的 `rwkv_miss_tune` / `rwkv_state_tune`（或 `RWKV-PEFT`），导出的 `.pth` 产物可直接挂到 `RWKV-Infer4CUDA` 上推理。完整流程见 [docs/training.zh-CN.md](../docs/training.zh-CN.md)：

```bash
# adapter
./rwkv_miss_tune --model <base>.pth --data data.jsonl --output out \
  --rank 16 --alpha 16 --targets all \
  --ctx 1024 --chunk 512 --batch-size 8 --epochs 1 --max-steps 800 \
  --lr 0.00002 --lr-final 0.000002 --warmup-steps 20 --wkv_tape

# state
./rwkv_state_tune --model <base>.pth --data data.jsonl --output out \
  --ctx 1024 --chunk 512 --batch-size 16 --max-steps 1200 \
  --lr 0.0001 --lr-final 0.00001 --warmup-steps 10
```

**学习率别抄错**：state 用 `1e-4`，adapter 用 `1e-5`–`2e-5`，两者不能互换。
更完整的参数说明见 [docs/training.zh-CN.md](../docs/training.zh-CN.md)。
