# dsh-rwkv-mount

[English](README.en.md) | 简体中文

把 RWKV-7 的 **state / adapter 请求级动态挂载**接进 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）。

每条用户消息先用**裸基模**判断该挂哪个能力，挂好之后，再把**原始 prompt** 交给挂载后的模型执行：

```
用户消息
   ↓
① 路由    裸基模 + 能力卡片清单  →  一次 mount_capability 调用
   ↓
② 挂载    请求级 state_id / adapter_id
   ↓
③ 执行    挂载后的模型跑原始 prompt  →  工具循环 / 终答
```

一个基模，若干几十 MB 的能力模块，运行时按请求组装——而不是每个技能都复制一份完整权重。

| | 传统多模型 | 本插件 |
|---|---|---|
| 加一个能力 | 再训一份完整权重 | 训一个几十 MB 的 adapter |
| 切换能力 | 重启服务加载新权重 | 同一进程内，请求级切换 |
| 存一份能力 | 数 GB | 10–24 MB |
| 谁来选 | 用户手动挑 | **基模自己判断**（也可以指定）|
| 前缀缓存 | 换模型全失效 | 沿用挂载时一直保留 |

**state** 改变的是模型从哪个初始状态进入任务；**adapter** 改变的是每一层局部的权重映射。要注入一项具体技能，adapter 的表达能力远大于 state——见[实测](docs/state-vs-adapter.zh-CN.md)。

---

## 预训练能力（开箱即用）

不想自己训练：[`models/`](models/) 里直接提供了三个给 RWKV-7 **g1m** 用、可立即挂载的 adapter（两份 2.9B、一份 7.2B；旧版 g1l 产物归档在 `models/legacy-g1l/`），以及把它们串起来的配置。

| 文件 | 大小 | 类型 | 适用基模 | 作用 |
|---|---|---|---|---|
| `neko-adapter-g1m.pth` | 23.7 MB | adapter | g1m **2.9B** | 猫娘人格 |
| `svg-adapter-g1m.pth` | 23.7 MB | adapter | g1m **2.9B** | 画 SVG |
| `neko-adapter-72b.pth` | 37.8 MB | adapter | g1m **7.2B** | 猫娘人格 |

以 **g1m 2.9B** 为例（注册 ID 需与 [`models/capabilities.json`](models/capabilities.json) 一致）：

```bash
cd models
for pair in "neko-g1m:neko-adapter-g1m.pth" "svg-g1m:svg-adapter-g1m.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/$file\"}"
done
```

然后把设置里的 `catalogPath` 指向 [`models/capabilities.json`](models/capabilities.json) 即可（若使用 g1m **7.2B**，注册 `neko-72b:neko-adapter-72b.pth` 并指向 [`models/capabilities-72b.json`](models/capabilities-72b.json)）。

> **每个 adapter 只能配训练它的基模。** adapter 带 `base_fingerprint`，挂到别的基模服务端会在推理时直接拒绝；旧版 `legacy-g1l/` 里的 state 只校验结构不校验来源，挂错了不报错，只是效果变差。具体基模版本与实测取舍见 [models/README.md](models/README.md)。

---

## 快速开始

### 1. 安装插件

打开 DSH 桌面端，左侧栏：**插件 → 添加插件**，填入本仓库地址：

```
https://github.com/Nice0o0/dsh-RWKV-Mount
```

安装后选**立即启用**。之后**设置**里会多出 **RWKV Mount** 一栏，每个会话的顶部会多一个 **RWKV Mount** 标签页。

> 从源码构建：`npm install && npm run build` 会产出 `lib/index.js`（宿主）和 `lib/client.js`（设置页）。
> 把**添加插件**指向本地目录，或填 `link:/绝对路径/dsh-RWKV-Mount`。

### 2. 启动后端

**推荐使用 [RWKV-Infer4CUDA](https://github.com/Nice0o0/RWKV-Infer4CUDA)**（`rwkv_lightning_cuda` 的轻量化纯 CUDA 推理版，协议 100% 兼容，支持 Continuous Batching、W8A16 `.rwkvq` 量化、`RWKV_CUDA_GRAPH=1` 加速以及请求级 `state_id` / `adapter_id` 热挂载；原有的 [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda) 也同样兼容）。
llama.cpp 的 slot state 是对话前缀缓存，换个 prompt 就失效，做不了挂载。

按平台从 **[RWKV-Infer4CUDA Releases](https://github.com/Nice0o0/RWKV-Infer4CUDA/releases)** 下载预编译压缩包（已自带 `rwkv_infer_server`、`rwkv_quantize`、词表和全部 CUDA 运行时动态库，**解压即跑，无需编译**；`.pth` 和离线量化后的 `.rwkvq` 均支持）：

**Windows (PowerShell)：**

```powershell
$env:RWKV_CUDA_GRAPH = "1"
.\rwkv_infer_server.exe `
  --model-path C:\path\to\rwkv7-g1m-2.9b-*.pth `
  --vocab-path .\rwkv_vocab_v20230424.txt `
  --host 127.0.0.1 --port 8000
```

**Linux (Bash)：**

```bash
RWKV_CUDA_GRAPH=1 ./rwkv_infer_server \
  --model-path /path/to/rwkv7-g1m-2.9b-*.pth \
  --vocab-path ./rwkv_vocab_v20230424.txt \
  --host 127.0.0.1 --port 8000
```

> 7.2B 或显存紧张时，可以先用压缩包里自带的 `rwkv_quantize` 转成 W8A16 `.rwkvq`（`./rwkv_quantize model.pth model_w8.rwkvq`）再启动（manifest 指纹沿用源权重，adapter 照常匹配）。
>
> **非 NVIDIA 显卡（例如 AMD GPU / ROCm）**：`RWKV-Infer4CUDA` 为纯 CUDA 后端（仅支持 NVIDIA `sm_75` 及以上显卡）。非 N 卡用户请改用上游 **[rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)** 作为推理后端（支持以 `-DRWKV_GPU_BACKEND=HIP` 从源码构建 AMD ROCm/HIP 后端，详见上游 [HIP 文档](https://github.com/Alic-Li/rwkv_lightning_cuda/blob/main/hip/doc/README.zh-CN.md)）。其 HTTP 接口、默认端口及 `state_id` / `adapter_id` 热挂载协议与本插件完全兼容，后续步骤无需改动。

### 3. 加载能力文件

[`models/`](models/) 里已有现成的 g1m adapter 文件。每次启动服务后注册一次（服务只把它们放在内存里）：

```bash
cd models
for pair in "neko-g1m:neko-adapter-g1m.pth" "svg-g1m:svg-adapter-g1m.pth"; do
  id="${pair%%:*}"; file="${pair##*:}"
  curl -X POST "http://127.0.0.1:8000/v1/adapters" -H "Content-Type: application/json" \
    -d "{\"adapter_id\":\"$id\",\"path\":\"$(pwd)/$file\"}"
done
```

现成的不合用？自己训一份，见 [docs/training.zh-CN.md](docs/training.zh-CN.md)（训练需用 `rwkv_lightning_cuda` 的 `rwkv_miss_tune` / `rwkv_state_tune` 或 `RWKV-PEFT`，产物直接加载到 `RWKV-Infer4CUDA`）。

### 4. 配置

**设置 → RWKV Mount** 里填三项：

| 字段 | 值 |
|---|---|
| 服务地址 | `http://127.0.0.1:8000` |
| 上游模型 ID | `/v1/models` 返回的 id |
| **catalogPath** | [`models/capabilities.json`](models/capabilities.json) 的绝对路径 |

改完下一条消息就生效，不用重启。点**刷新状态**，看到 `可挂载 N / M 个能力` 就说明配置对上了。
之后发一条消息，打开会话顶部的 **RWKV Mount** 标签页，就能看到这一步路由选了什么、实际挂了什么。

> 想用自己的能力卡？可以参考 [`examples/capabilities.filled.json`](examples/capabilities.filled.json)（含猫娘、SVG、表格三张示例卡），
> 改掉里面的 `adapterId`，再把 `catalogPath` 指向你的副本。字段说明见 [docs/cards.zh-CN.md](docs/cards.zh-CN.md)。

---

## 为什么要动态挂载

给模型加技能，常见做法是再训一个完整模型：

```
model_final.pth
model_final_v2.pth
model_final_this_one_is_final.pth
```

这个插件换了个层次：**权重是稳定的底座，能力是运行时挂上去的附件**。

```
当前请求真正运行的模型 = 基模 + 该请求挂载的 state/adapter
```

| | 传统多模型 | 本插件 |
|---|---|---|
| 加一个能力 | 再训一份完整权重 | 训一个几十 MB 的 adapter |
| 切换能力 | 重启服务加载新权重 | 同一进程内，请求级切换 |
| 存一份能力 | 数 GB | 10–24 MB |
| 谁来选 | 用户手动挑 | **基模自己判断** |
| 前缀缓存 | 换模型全失效 | 沿用挂载时不失效 |

**state** 改的是模型从哪个初始状态进入任务（运行轨迹的起点）；
**adapter** 改的是每一层局部的权重映射。
两者不是同一个自由度——这决定了它们各自擅长什么，见下面的实测。

---

## 能干什么

- **按能力路由**：说「画一只猫」挂图形能力，说「整理成表格」挂表格能力，说「你好」什么都不挂。
- **请求级热挂载**：同一个已加载的基模，连续请求可以跑不同能力。不用重启，不用换模型。
- **三种指定挂载的方式**：让基模自己选、在设置里固定、或按消息临时覆盖。
- **能力卡片即配置**：一个 JSON 文件描述有哪些能力、各自挂什么。
- **挂载前先校验**：引用了服务端不存在的 id 的卡片不会交给路由模型。
- **内置轨迹查看器**：会话顶部的 **RWKV Mount** 标签页显示每次请求的路由选择、实际挂载、以及模型收到的原始字节。

---

## 三种挂载方式

| 方式 | 位置 | 生效范围 | 额外生成 |
|---|---|---|---|
| **消息指令** | 在输入框里写 `@state:xxx` | 仅这一条消息 | **0** |
| **固定挂载** | 设置 → 固定挂载 | 每条消息 | **0** |
| **能力路由** | 自动 | 兜底 | 1 |

```
@mount:svg-graphics 画一只猫
@state:state-01a2 @adapter:tables-final @scale:0.3 把这个整理成表格
@unmount 2+2 等于几
```

完整语法见 [docs/mounting.zh-CN.md](docs/mounting.zh-CN.md)。

---

## 人格能力会削弱原有能力吗

一个改「怎么说话」的能力，也可能改坏「怎么思考」。用 300 道题（mmlu / hellaswag / winogrande / gsm8k / MATH-500 / HumanEval 各 50 道）测了挂载猫娘人格之后的表现：

| | mmlu | hellaswag | winogrande | gsm8k | MATH-500 | HumanEval | **平均** |
|---|---:|---:|---:|---:|---:|---:|---:|
| 裸基模 | 28% | 38% | 30% | 46% | 26% | 0% | **28.0%** |
| + state | **38%** | **52%** | 12% | **50%** | 20% | 0% | **28.7%** |
| + adapter | 24% | 22% | **34%** | 48% | 12% | 0% | **23.3%** |

**adapter 掉了约 5 分，state 没有可测量的损失。** adapter 的损伤集中在推理（hellaswag 38% → 22%）和竞赛数学（MATH-500 26% → 12%）——它改的是每层六类权重，有附带损伤是预期内的。state 只动 `time_state`（10.5 MB vs 23.7 MB），落在裸基模的噪声范围内。

引用这组数字前请注意两点：

- **换个 prompt 结论就反了。** 同一批题如果用插件的 *Agent* 提示词跑，两个挂载都会比裸基模**高 20 分以上**——因为 Agent 提示词把裸模型推进了无限 `<think>`（33% 的题交白卷），挂载只是治好了这个。只有 benchmark 原生的 prompt 才是公平的基线。
- **50 道题代表 ±7% 的误差。** −4.7 的平均值处于噪声边缘，能信的是各单项的下降幅度。

完整方法、各 benchmark 的判分规则和复现步骤：**[docs/capability-retention.md](docs/capability-retention.md)**。

---

## 什么时候重新判断

默认首条消息路由一次后沿用——一次路由就是一次额外生成，换挂载还会让服务端前缀缓存失效。

| 触发 | 时机 |
|---|---|
| `first` | 会话第一条消息 |
| `cleared` | 会话挂载被清空后的下一条消息 |
| `explicit` | 明确要求切换（「切换到表格能力」）或开启 `routeEveryMessage` |
| `topic-shift` | 和已挂载能力的话题相似度过低 |
| `mount-unavailable` | 挂着的 state/adapter 在服务端消失了 |
| `retry` | 上次路由失败（后端不可达）或达到 `refreshEveryMessages` 周期 |

（注：纯应答/寒暄会直接短路为 `via: "filler"`，不消耗路由生成。）

细节见 [docs/routing.zh-CN.md](docs/routing.zh-CN.md)。

---

## 已知边界

- **一次只能挂一个 state + 一个 adapter**：服务端接口是单值，不支持多 adapter 叠加。
- **服务重启后 state/adapter 清空**：需要重新上传；插件会在挂载失败后自动重查清单。
- **state 无法校验权重来源**：服务端只校验结构。挂错 state 不会报错，只是输出变差。
- **2.9B 的语义理解有限**：能稳定输出合法格式，但「画温度计」可能给出无关图形。
- **不支持并行工具调用**（RWKV 单步一个调用）。
- **图片 / 附件**会变成 `[image]` / `[file]` 占位符。
- **训练需要与原权重同精度的基模**：量化基模仅支持推理。
- **`adapterScale` 默认按 manifest 里的 1.0**：小语料训出来的 adapter 可能过触发，建议实测后写进卡片配置。

---

## 文档

| 文档 | 内容 |
|---|---|
| [能力卡片](docs/cards.zh-CN.md) | 字段说明、描述怎么写、`system` 覆盖 |
| [挂载方式](docs/mounting.zh-CN.md) | 指令式挂载、固定挂载、优先级 |
| [路由时机](docs/routing.zh-CN.md) | 重路由触发条件、话题切换检测 |
| [设置项](docs/settings.zh-CN.md) | 每个字段及其默认值 |
| [训练能力](docs/training.zh-CN.md) | 数据集来源、转换脚本、字节规则、产物体检 |
| [state vs adapter](docs/state-vs-adapter.zh-CN.md) | 实测对比与叠加结果 |
| [多 adapter 合并](docs/adapter-merging.zh-CN.md) | 六种合并尝试全失败的原因与数据 |
| [能力保留基准](docs/capability-retention.md) | 完整方法、各 benchmark 判分规则、prompt 敏感性 |
| [排查](docs/troubleshooting.zh-CN.md) | RWKV 标签页、落盘格式、常见症状 |
| [与 dsh-rwkv-plugin 的关系](docs/relationship.zh-CN.md) | 并存方式、provider id 冲突 |
| [开发](docs/development.zh-CN.md) | 打包、测试、代码结构 |

---

## 许可

以 [MIT](LICENSE) 发布。

思路来自 [《从 State Tuning、MiSS 到 Dynamic State & Adapter Loading》](https://zhuanlan.zhihu.com/p/2084593015339991309)（Alic-Li）——「Base + State + Adapter = 当前请求真正使用的模型」。

基于 [dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin)（MIT）、
[RWKV-Infer4CUDA](https://github.com/Nice0o0/RWKV-Infer4CUDA)（MIT，推荐推理后端）、
[rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)（上游推理协议与训练工具）、
[RWKV](https://github.com/BlinkDL/RWKV-LM)（Apache-2.0）、
[MiSS](https://arxiv.org/abs/2409.15371)、
[rwkv-tokenizer](https://github.com/cahya-wirawan/rwkv-tokenizer)（MIT OR Apache-2.0）。

训练数据来自 [svgrepo](https://huggingface.co/datasets/nyuuzyou/svgrepo)（CC0/Apache/PD/MIT 子集）、
[wikitables](https://huggingface.co/datasets/penfever/wikitables)（维基百科，CC BY-SA 派生）、
[NekoQA-10K](https://huggingface.co/datasets/liumindmind/NekoQA-10K)（Apache-2.0）。
