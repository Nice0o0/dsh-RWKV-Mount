# dsh-rwkv-mount

[English](README.md) | 简体中文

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
| 谁来选 | 用户手动挑 | **基模自己判断**（也可手动指定） |
| 前缀缓存 | 换模型全失效 | 沿用挂载时不失效 |

**state** 改的是模型从哪个初始状态进入任务（运行轨迹的起点）；**adapter** 改的是每一层局部的权重映射。实测在"注入一项具体技能"上，adapter 的表达能力远大于 state（见[实测对比](docs/state-vs-adapter.zh-CN.md)）。

---

## 快速开始

### 1. 准备后端

**必须用 [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)**：只有它支持请求级 `state_id` / `adapter_id`。

实测 llama.cpp 的 slot state 是**对话前缀缓存**：`/slots/0?action=restore` 能读回几十 MB state，但下一个 prompt `cache_n=0`、`prompt_n=<全量重算>`，换 prompt 就失效，不是可迁移的初始状态。所以本插件不含 llama.cpp 后端，也不做「把能力编成文本前缀」的降级——那只是 prompt-space 伪装，不是真挂载。

从 [releases](https://github.com/Alic-Li/rwkv_lightning_cuda/releases) 下载对应平台的包，解压即用：

```bash
./rwkv_lighting_cuda \
  --model-path /path/to/model.pth \
  --vocab-path ./rwkv_vocab_v20230424.txt \
  --host 127.0.0.1 --port 8010
```

### 2. 上传 state / 注册 adapter

```bash
# 初始 state（≤512 MiB）
curl -X POST "http://127.0.0.1:8010/v1/state/upload" -F "file=@./my-state.pth"
# → {"state_id":"my-state-01a1086e-..."}

# MiSS adapter
curl -X POST "http://127.0.0.1:8010/v1/adapters"   -H "Content-Type: application/json"   -d '{"adapter_id":"svg","path":"/abs/path/adapter-final.pth"}'
```

> 服务重启后上传的 state 与注册的 adapter 会清空，需要重新上传。

### 3. 安装插件

```bash
npm install && npm run build     # → lib/index.js + lib/client.js
```

DSH 桌面端：侧栏 **插件 → 添加插件**，填入本仓库地址或本地路径，启用后打开 **设置 → RWKV Mount**。

### 4. 配置

填服务地址、上游模型 ID，再把 `catalogPath` 指向[能力卡片](docs/cards.zh-CN.md) JSON：

```bash
cp examples/capabilities.filled.json ~/rwkv/capabilities.json
# 改里面的 adapterId 为你服务端的 id，然后把 catalogPath 指向这个文件
```

保存即生效。设置页点「刷新状态」看到 `可挂载 N / M 个能力` 就说明路通了。

---

## 三种挂载方式

| 方式 | 在哪设 | 生效范围 | 花几次生成 |
|---|---|---|---|
| **消息指令** | 对话框里 `@state:xxx` | 只这一条消息 | **0 次** |
| **固定挂载** | 设置页「固定挂载」 | 所有消息 | **0 次** |
| **能力路由** | 自动 | 兜底 | 1 次 |

```
@mount:svg-graphics 画一只猫
@state:state-01a2 @adapter:tables-final @scale:0.3 整理成表格
@unmount 帮我算一下 2+2
```

细节见[三种挂载方式](docs/mounting.zh-CN.md)。

---

## 能干什么

- **按能力路由**：说"画一只猫"挂图形能力，"整理成表格"挂表格能力，"你好"什么都不挂。
- **请求级热挂载**：同一个已加载的基模，连续请求跑不同能力，不用重启、不用换模型。
- **三种指定方式**：让基模选、设置里固定、或对话里用指令临时点名。
- **能力卡片即配置**：一个 JSON 描述有哪些能力、各自挂什么，改文件即改能力集。
- **挂载前校验**：引用不存在的 state/adapter 的卡片不会交给模型。
- **内置运行轨迹**：对话视图的「RWKV Mount」标签页显示每次请求的路由、挂载和模型收到的字节。

---

## 已知边界

- **一次只能挂一个 state + 一个 adapter**：服务端接口是单值，不支持多 adapter 叠加。
- **服务重启后 state/adapter 清空**：需要重新上传；插件会在挂载失败后自动重查清单。
- **state 无法校验权重来源**：服务端只校验结构，不绑定训练时的权重。挂错 state 不会报错，只是输出变差。
- **2.9B 级别的模型语义理解有限**：能稳定输出合法格式，但"画温度计"可能给出无关图形。这是基模能力问题，不是挂载链路问题。
- **不支持并行工具调用**（RWKV 单步一个调用）。
- **图片 / 附件**变成 `[image]` / `[file]` 占位符。
- **训练需要与原权重同精度的基模**：量化基模仅支持推理。
- **`adapterScale` 默认走 manifest 的 1.0**：小语料训的 adapter 会过度侵入，必须实测后写进卡片。

---

---

## 文档

| 文档 | 内容 |
|---|---|
| [能力卡片](docs/cards.zh-CN.md) | 字段说明、描述怎么写、`system` 覆盖 |
| [三种挂载方式](docs/mounting.zh-CN.md) | 消息指令、固定挂载、优先级 |
| [挂载时机](docs/routing.zh-CN.md) | 何时重路由、话题切换判定 |
| [设置项](docs/settings.zh-CN.md) | 全部配置字段与默认值 |
| [训练能力文件](docs/training.zh-CN.md) | 数据来源、转换脚本、字节规则、体检 |
| [state vs adapter](docs/state-vs-adapter.zh-CN.md) | 实测对比与叠加结果 |
| [排查](docs/troubleshooting.zh-CN.md) | 轨迹页、落盘格式、常见现象 |
| [与 dsh-rwkv-plugin 的关系](docs/relationship.zh-CN.md) | 能否共存、provider 冲突 |
| [开发](docs/development.zh-CN.md) | 打包、测试、代码结构 |

---

## 致谢与许可

思路来自 [《从 State Tuning、MiSS 到 Dynamic State & Adapter Loading》](https://zhuanlan.zhihu.com/p/2084593015339991309)（Alic-Li）——"Base + State + Adapter = 当前请求真正使用的模型"；引擎与训练工具是 [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)；插件骨架与 wire 协议来自 [dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin)；模型见 [RWKV](https://github.com/BlinkDL/RWKV-LM)（Apache-2.0）与 [MiSS](https://arxiv.org/abs/2409.15371)。

本项目以 [MIT](LICENSE) 发布。
