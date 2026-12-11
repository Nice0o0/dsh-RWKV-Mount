# 挂载时机与路由策略

[English](routing.md) | 简体中文 | [返回 README](../README.md)

默认「首条消息路由一次，之后沿用」。一次路由 = 一次额外生成；换挂载会让服务端前缀缓存失效。

---

默认「首条消息路由一次，之后沿用」。理由：一次路由 = 一次额外生成；换挂载会让服务端前缀缓存失效。

| 触发 | 时机 |
|---|---|
| `first` | 会话第一条消息 |
| `cleared` | 会话挂载被清空后的下一条消息 |
| `explicit` | 明确要求切换（"切换到表格能力"）或开启 `routeEveryMessage` |
| `topic-shift` | 和已挂载能力话题相似度过低 |
| `mount-unavailable` | 挂着的 state/adapter 在服务端消失了 |
| `directive` | 消息里有 `@` 指令，或有固定挂载 |
| `retry` | 上次路由失败（后端不可达）或达到 `refreshEveryMessages` 周期 |

> 纯应答和寒暄会直接短路为 `via: "filler"`，不消耗路由生成。
> "换成蓝色"这类编辑指令不会触发重路由——只有紧邻能力关键词（能力/模式/adapter/state）的切换动词才算。

| 设置 | 默认 | 说明 |
|---|---|---|
| `routeEveryMessage` | false | 每条消息都重新路由 |
| `routeOnTopicShift` | true | 换话题时重路由 |
| `topicShiftThreshold` | 0.05 | 内容 bigram 的 Jaccard 相似度低于此值算换话题 |
| `refreshEveryMessages` | 0 | 每 N 条消息重路由；0 关闭 |

---
