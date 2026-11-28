# state vs adapter：实测对比

[English](state-vs-adapter.md) | 简体中文 | [返回 README](../README.zh-CN.md)

同语料、同步数下的对比（2.9B，rank 16）。

---

同语料、同步数下的对比（2.9B，rank 16）：

| | 训练 loss | 通用对话 | 目标任务 |
|---|---|---|---|
| adapter | **0.71** | ✅ 正常 | ✅ 8/8 |
| state | 1.36 | ⚠️ 词汇碎片乱码 | ❌ 组不成结构 |
| 裸基模 | — | ✅ | ❌ 0/8 |

state 学到了目标的**词表**（`Path`、`Rect`、`width` 这些标签名），但学不会**语法**——这符合它的本质：只改运行轨迹的起点，不改每层映射。

叠加也没有收益（独立训的 state + adapter）：

| 配置 | 通过率 |
|---|---|
| adapter 单独 | 5/5 |
| state + adapter | 2/5 ~ 0/5 |

**结论：优先用 adapter。** 要叠必须带 adapter 一起训 state（`rwkv_miss_tune --state`），否则两者的轨迹起点与映射互相冲突。

state 仍有适用场景：固定 System 的单一用途服务、只需微调风格而非注入技能、或对体积敏感时（10 MB vs 24 MB）。

---
