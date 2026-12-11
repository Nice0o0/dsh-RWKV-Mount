# Troubleshooting

English | [简体中文](troubleshooting.zh-CN.md) | [Back to README](../README.en.md)

Start with the trace: it records each request's routing choice, the state/adapter actually mounted, and the exact bytes the model received. Most problems resolve at that layer.

---

### The "RWKV Mount" tab

A request bar proportional to tokens on top, then a ledger grouped by request:

```
[only fallbacks]        5 records · 2 routes · 2 capabilities chosen · mounted svg-graphics
request ▓▓▓▓▓▓▓░░░▓▓▓░░░░░░
model   rwkv-2.9b
total   1,234 tokens total
┌──────────────────────────────────┬─────────────────────┐
│ #1  route  {"id":"none",...}     │ mount               │
│     mount  nothing, bare base    │ capability svg-graphics │
│     answer final model           │ state —             │
│ #2  route  {"id":"svg-graphics"} │ adapter svg-final @1│
│     mount  svg-graphics · first  │ reason  user wants… │
│     answer final model           │ prompt (bytes sent) │
└──────────────────────────────────┴─────────────────────┘
```

Click a row to open the panel; click again to close. It shows the mounted `stateId` / `adapterId` / scale, the router's reason, **the exact prompt the model received**, the raw output, the thinking block, token counts and duration.

### On-disk trace

`~/.dsh/sessions/<workspace>/<session>/rwkv-trace.jsonl`:

```json
{"stage":"route",  "output":"<tool_call>{...}", "action":"tool mount_capability", "outcome":"run"}
{"stage":"mount",  "mount":{"cardId":"svg-graphics","trigger":"first","via":"model","adapterId":"svg"}}
{"stage":"step",   "decision":"final model", "mount":"svg-graphics", "totalTokens":512, "durationMs":3400}
```

### Common symptoms

| Symptom | Cause | Fix |
|---|---|---|
| Routing keeps picking wrong | `description` written as a technical spec | Rewrite as the user would ask, and rule out misreadings |
| Always declines | Too few cards, or descriptions do not cover the request | Add cards; check `via` in the trace |
| `via: no-cards` | Cards reference states/adapters that do not exist | Check the settings page status |
| `via: failed` | Backend unreachable | Check the server; the next message retries automatically |
| Mounted but nothing changed | Training failed, or the System prefix does not match | Run `health-check`; check the card's `system` |
| A capability leaked into the session title | An internal request was treated as a user task | The `purpose` check skips these; report it if it recurs |

---
