# Relationship to dsh-rwkv-plugin

English | [简体中文](relationship.zh-CN.md) | [Back to README](../README.en.md)

Both plugins can be installed side by side: the provider ids differ (`rwkv` vs `rwkv-mount`), so neither overrides the other.

---

[dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin) registers RWKV as a DSH provider with a **process-level** state/adapter.

This plugin reuses a lot of its code — the wire format, parser repairs, duplicate gate, context folding — and differs only in the request flow:

| | dsh-rwkv-plugin | This plugin |
|---|---|---|
| Request flow | Execute directly | Route → mount → execute |
| state/adapter | Fixed per process | Per request, chosen by the base model or named by you |
| Provider id | `rwkv` | **`rwkv-mount`** |
| Trace | Its own tab | Its own tab + token bar |

**Both can be installed side by side.** The provider ids differ, so neither overrides the other — convenient during a migration.

---
