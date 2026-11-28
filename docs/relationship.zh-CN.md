# 与 dsh-rwkv-plugin 的关系

[English](relationship.md) | 简体中文 | [返回 README](../README.zh-CN.md)

两个插件可以同时安装：provider id 不同（`rwkv` vs `rwkv-mount`），不会互相覆盖。

---

[dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin) 把 RWKV 接成 DSH 的 provider，state/adapter 是**进程级固定**的。

本插件复用了它的 wire 格式、解析容错、重复拦截、上下文折叠等大量代码，区别只在请求流程：

| | dsh-rwkv-plugin | 本插件 |
|---|---|---|
| 请求流程 | 直接执行 | 路由 → 挂载 → 执行 |
| state/adapter | 进程级固定 | 请求级，由基模选或手动指定 |
| provider id | `rwkv` | **`rwkv-mount`** |
| 运行轨迹 | 独立标签页 | 独立标签页 + token 条 |

**两个插件可以同时安装。** provider id 不同，不会互相覆盖；迁移期间可以并排对比。

---
