# 能力卡片：字段、描述怎么写、`system` 覆盖

[English](cards.md) | 简体中文 | [返回 README](../README.md)

服务端只返回 id 和形状，没有任何语义。「这个 state 是干什么的」必须由你写，这也是路由准确率的唯一来源。

---

服务端只返回 id 和形状，**没有任何语义**。"这个 state 是干什么的"必须由你写，这也是路由准确率的唯一来源。

```json
{
  "version": 1,
  "cards": [
    {
      "id": "svg-graphics",
      "name": "SVG graphics",
      "description": "Draw vector graphics and illustrations as SVG markup. Use it when the user asks to draw, sketch, or illustrate something.",
      "tags": ["svg", "draw", "画图"],
      "mount": { "adapterId": "svg", "adapterScale": 1 },
      "system": "You are a local-first assistant with read-only tools..."
    }
  ]
}
```

### 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 模型写进工具调用的值，大小写不敏感 |
| `name` | | 路由看到的短名，默认同 `id` |
| `description` | ✅ | **最关键**：写成"用户会怎么提这个需求" |
| `tags` | | 帮模型消歧，也参与话题切换判定 |
| `mount.stateId` | 二选一 | `/v1/state/upload` 返回的 `state_id` |
| `mount.adapterId` | 二选一 | `/v1/adapters` 注册的 `adapter_id` |
| `mount.adapterScale` | | 绝对有效缩放；省略用 manifest 的 |
| `mount.adapterVersion` | | 固定版本；省略用最新注册的 |
| `system` | | 挂载期间替换 DSH 的系统提示，见下 |
| `enabled` | | `false` 时不提供给路由 |

### 描述怎么写

同一个中文请求，两种描述：

```
❌ "Turn numbers into Markdown tables with a conclusion."
   → 模型认为要先找文件，去调 list_files / search_files，路由失败

✅ "Format data as a Markdown table... This capability formats whatever
    data appears in the request; it does not look for files."
   → 正确选中 data-tables
```

**原则**：描述里要排除模型可能的误解。它按字面联想选工具，不会推理"这个能力应该干什么"。

### `system`：让运行时字节匹配训练

state/adapter 学的是「**特定前缀 → 答案**」的映射。如果训练时的 System 和推理时的 System 不是同一段字节，能力会失效——模型看到的分布它从没见过。

实测案例：adapter 训练时 System 只有一句能力契约（1416 字符），运行时 DSH 发的是完整编码 agent 指令（1800+ 字符），结果模型输出无关内容。

两种解法：

1. **训练时用运行时的 System**（推荐，能力能同时用工具）
2. **卡里写 `system`**（当前做法，不用重训，但挂载期间会丢掉 DSH 的工具引导）

```json
{ "id": "svg", "description": "把画图请求生成 SVG 图形。", "mount": { "adapterId": "svg" }, "system": "<训练时用的那段 System>" }
```

---
