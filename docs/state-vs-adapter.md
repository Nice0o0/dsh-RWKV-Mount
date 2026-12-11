# State vs adapter: measurements

English | [简体中文](state-vs-adapter.zh-CN.md) | [Back to README](../README.en.md)

Same corpus, same step count (2.9B, rank 16).

---

Same corpus, same step count (2.9B, rank 16):

| | Training loss | General chat | Target task |
|---|---|---|---|
| Adapter | **0.71** | ✅ works | ✅ 8/8 |
| State | 1.36 | ⚠️ vocabulary fragments | ❌ cannot form structure |
| Bare base | — | ✅ | ❌ 0/8 |

The state learned the target's **vocabulary** (`Path`, `Rect`, `width`) but not its **grammar** — which follows from what it is: it changes where the trajectory starts, not how each layer computes.

Stacking did not help either (state and adapter trained independently):

| Configuration | Pass rate |
|---|---|
| Adapter alone | 5/5 |
| State + adapter | 2/5 to 0/5 |

**Conclusion: prefer adapters.** To stack, the state must be trained *with* the adapter (`rwkv_miss_tune --state`), otherwise the two disagree about both the starting point and the mapping.

States still have uses: a single-purpose service with a fixed system prompt, adjusting style rather than injecting a skill, or when size matters (10 MB vs 24 MB).

---
