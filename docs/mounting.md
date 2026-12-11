# Three ways to mount

English | [简体中文](mounting.zh-CN.md) | [Back to README](../README.en.md)

Highest priority first: message directive > fixed mount > capability routing. The first two skip the router and cost no extra generation.

---

Highest priority first:

| Way | Where | Scope | Extra generations |
|---|---|---|---|
| **Message directive** | `@state:xxx` in the chat box | That one message | **0** (skips routing) |
| **Fixed mount** | Settings → Fixed mount | Every message | **0** (skips routing) |
| **Capability routing** | Automatic | Fallback | 1 |

### Message directives

Written at the start of a message; stripped before anything else sees it:

| Directive | Effect |
|---|---|
| `@mount:<card id>` | Mount that capability card |
| `@state:<state id>` | Mount that initial state |
| `@adapter:<adapter id>` | Mount that adapter |
| `@scale:<number>` | Override the adapter's effective scale |
| `@unmount` | Mount nothing; run the bare base model |

```
@mount:svg-graphics draw a cat
@state:state-01a2 @adapter:tables-final @scale:0.3 turn this into a table
@unmount what is 2+2
```

Three deliberate decisions:

1. **A directive applies to its message only** — it does not change the session's mount.
2. **Only the leading run is parsed.** A mid-sentence `@state:` is more likely prose, and DSH's own `@src/main.ts` path references are left untouched.
3. **An empty `@state:` clears** rather than doing nothing.

### Fixed mount

Fill in a state/adapter in **Settings → Fixed mount** and every message uses it, skipping the router entirely. The inputs offer the server's actual ids as suggestions.

It is mutually exclusive with routing: while a fixed mount is set, `catalogPath` cards are not used.

---
