# 全部设置项

[English](settings.md) | 简体中文 | [返回 README](../README.md)

设置在「设置 → RWKV Mount」，保存即生效——provider 每次请求都重读设置，不用重启。

---

设置页即时保存。模型编辑器是例外：它持草稿，点保存才写 Host——逐字符写入会把半截的模型持久化，Host 校验失败后编辑器被关掉。

### 推理服务

| 字段 | 说明 |
|---|---|
| 模型列表 | 每个含 `id`、`name`、`baseURL`、`model`、`apiKey`、`headers`、`contextWindow`、单模型 `thinking` / `historyEmptyThink`、兜底 `stateId` / `adapterId` |

### 能力与挂载

| 字段 | 默认 | 说明 |
|---|---|---|
| `catalogPath` | `''` | 能力卡片 JSON 路径。空 = 不路由 |
| `fixedStateId` / `fixedAdapterId` | `''` | 固定挂载，跳过路由 |
| `fixedAdapterScale` | 1 | 固定 adapter 的缩放 |
| `routerStateId` / `routerAdapterId` | `''` | 路由阶段自身的挂载；空 = 裸基模路由 |
| `routeEveryMessage` | false | |
| `routeOnTopicShift` | true | |
| `topicShiftThreshold` | 0.05 | |
| `refreshEveryMessages` | 0 | |

### 执行阶段

| 字段 | 默认 | 说明 |
|---|---|---|
| `thinking` | `'full'` | `full` → prompt 以 `Assistant: <think` 结尾 |
| `historyEmptyThink` | true | 历史步骤只留空 `<think></think>` |
| `maxSteps` | 15 | 超过后撤工具强制收尾 |
| `maxConsecutiveFailures` | 2 | |
| `protocolRetries` | 2 | 格式重问次数 |
| `blockedRetries` | 3 | 执行阶段被拦截/未知工具的重试次数（路由阶段固定为 0） |
| `decisionMaxTokens` / `answerMaxTokens` | 4096 | |
| `sampling` | `{ temperature: 0.35, topK: 65536, topP: 0.85, presencePenalty: 0.5, frequencyPenalty: 0.2, penaltyDecay: 0.996 }` | RWKV 采样参数 |
| `taskContract` | `''` | 追加到系统提示末尾的 `Task-specific contract` |
| `toolMode` | `'mapped'` | `mapped`（映射为 RWKV 工具 schema）/ `passthrough` |
| `toolNames` | `'dsh'` | `dsh` / `trained` 工具命名风格 |
| `excludeTools` | `[]` | 对模型隐藏的工具名列表 |
| `currentDate` | true | 在系统提示里附加当前日期行 |
| `timeZone` | `''` | `currentDate` 使用的 IANA 时区；留空取本机时区 |
| `editMode` | `'tolerant'` | `tolerant` / `line-edit` / `literal` |
| `historyMode` | `'auto-fold'` | `auto-fold` / `full` / `worklist` / `relay` |

### 兜底与排查

| 字段 | 默认 | 说明 |
|---|---|---|
| `loopGuard` | true | 客户端复读截断 |
| `outputRepairs` | true | 解析容错、工具名/参数纠正 |
| `guards` | true | 格式重问、重复拦截、强制收尾 |
| `duplicateGateMode` | `'bounded'` | 重复调用拦截模式：`bounded` / `epoch` / `adjacent` / `off` |
| `searchCallBudget` | 2 | 每轮 `web_search` / `web_fetch` 上限（0 表示关闭） |
| `answerOpenerMode` | `'zh-only'` | 收尾阶段开头引导：`zh-only` / `default` / `none` |
| `fallbackSummary` | false | 收尾阶段提取为空时是否回退到摘要文本 |
| `recordTraces` | true | 写 `rwkv-trace.jsonl`（对话视图的 RWKV Mount 标签页） |
| `traceDir` | `''` | 空 = 写在 DSH 会话目录旁边 |

---
