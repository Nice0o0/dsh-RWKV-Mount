# 排查

[English](troubleshooting.md) | 简体中文 | [返回 README](../README.md)

失败先看运行轨迹——它记录了每次请求的路由选择、实际挂载的 state/adapter，以及模型收到的完整字节。多数问题在这一层就能定位。

---

### 对话视图的「RWKV Mount」标签页

顶部是按 token 比例的请求条，下面按请求分组的台账：

```
[只看兜底]              5 条记录 · 2 次路由 · 2 次选中能力 · 当前挂载 svg-graphics
请求  ▓▓▓▓▓▓▓░░░▓▓▓░░░░░░
模型  rwkv-2.9b
总计  1,234 token 总计
┌──────────────────────────────────┬─────────────────────┐
│ #1  路由   {"id":"none",...}      │ 挂载                 │
│     挂载   未挂载，走裸基模        │ 能力  svg-graphics    │
│     作答   final model            │ state —              │
│ #2  路由   {"id":"svg-graphics"}  │ adapter svg-final @1 │
│     挂载   svg-graphics · 首条消息 │ 路由理由 用户要画图…  │
│     作答   final model            │ 实际提示词（模型收到的字节）│
└──────────────────────────────────┴─────────────────────┘
```

点一行才展开右侧面板，再点收起。面板里能看到：

- 挂载的 `stateId` / `adapterId` / scale
- 路由给的理由
- **模型实际收到的完整 prompt**
- 模型原始输出、思考块、token 数、耗时

### 落盘文件

`~/.dsh/sessions/<工作区>/<会话>/rwkv-trace.jsonl`：

```json
{"stage":"route",  "output":"<tool_call>{...}", "action":"tool mount_capability", "outcome":"run"}
{"stage":"mount",  "mount":{"cardId":"svg-graphics","trigger":"first","via":"model","adapterId":"svg"}}
{"stage":"step",   "decision":"final model", "mount":"svg-graphics", "totalTokens":512, "durationMs":3400}
```

### 常见现象

| 现象 | 原因 | 处置 |
|---|---|---|
| 路由总选不对 | `description` 写成了技术描述 | 改写成用户提问的说法，并排除误解 |
| 一直弃权 | 卡片太少或描述不覆盖 | 加卡；看轨迹里 `via` |
| `via: no-cards` | 卡片引用的 state/adapter 不存在 | 查设置页状态 |
| `via: failed` | 后端不可达 | 检查服务；下条消息会自动重试 |
| 挂上但效果没变 | state/adapter 训练失败，或 System 前缀不匹配 | 跑 `health-check`；检查卡的 `system` 字段 |
| 能力影响到了会话标题 | 内部请求被当成了用户任务 | 已在 `purpose` 检查处跳过；若复现请报 issue |

---
