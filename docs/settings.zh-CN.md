# 全部设置项

[English](settings.md) | 简体中文 | [返回 README](../README.zh-CN.md)

设置在「设置 → RWKV Mount」，保存即生效——provider 每次请求都重读设置，不用重启。

---

设置页即时保存。模型编辑器是例外：它持草稿，点保存才写 Host——逐字符写入会把半截的模型持久化，Host 校验失败后编辑器被关掉。

### 推理服务

| 字段 | 说明 |
|---|---|
| 模型列表 | 每个含 `id` / `baseURL` / `model` / `apiKey` / `contextWindow` / 兜底 `stateId`、`adapterId` |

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
| `decisionMaxTokens` / `answerMaxTokens` | 4096 | |
| `editMode` | `'tolerant'` | `tolerant` / `line-edit` / `literal` |
| `historyMode` | `'auto-fold'` | `auto-fold` / `full` / `worklist` / `relay` |

### 兜底与排查

| 字段 | 默认 | 说明 |
|---|---|---|
| `loopGuard` | true | 客户端复读截断 |
| `outputRepairs` | true | 解析容错、工具名/参数纠正 |
| `guards` | true | 格式重问、重复拦截、强制收尾 |
| `recordTraces` | true | 写 `rwkv-trace.jsonl`（对话视图的 RWKV Mount 标签页） |
| `traceDir` | `''` | 空 = 写在 DSH 会话目录旁边 |

---
