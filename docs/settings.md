# Settings

English | [简体中文](settings.zh-CN.md) | [Back to README](../README.md)

Settings live in Settings → RWKV Mount and apply immediately — the provider re-reads them on every request.

---

Everything saves immediately, with one exception: the model editor holds a draft until its Save button. Writing model fields on every keystroke persisted half-typed models, and once the Host rejected the write the editor closed mid-edit.

### Inference server

| Field | Meaning |
|---|---|
| Model list | Each has `id` / `baseURL` / `model` / `apiKey` / `contextWindow` / fallback `stateId`, `adapterId` |

### Capabilities and mounting

| Field | Default | Meaning |
|---|---|---|
| `catalogPath` | `''` | Capability card JSON. Empty = no routing |
| `fixedStateId` / `fixedAdapterId` | `''` | Fixed mount; skips routing |
| `fixedAdapterScale` | 1 | Scale for the fixed adapter |
| `routerStateId` / `routerAdapterId` | `''` | Mount for the routing generation itself; empty = bare base model |
| `routeEveryMessage` | false | |
| `routeOnTopicShift` | true | |
| `topicShiftThreshold` | 0.05 | |
| `refreshEveryMessages` | 0 | |

### Execution

| Field | Default | Meaning |
|---|---|---|
| `thinking` | `'full'` | `full` ends the prompt with `Assistant: <think` |
| `historyEmptyThink` | true | Past steps keep only an empty `<think></think>` |
| `maxSteps` | 15 | Tools are withdrawn past this to force a closeout |
| `maxConsecutiveFailures` | 2 | |
| `protocolRetries` | 2 | Format re-asks |
| `decisionMaxTokens` / `answerMaxTokens` | 4096 | |
| `editMode` | `'tolerant'` | `tolerant` / `line-edit` / `literal` |
| `historyMode` | `'auto-fold'` | `auto-fold` / `full` / `worklist` / `relay` |

### Fallbacks and diagnostics

| Field | Default | Meaning |
|---|---|---|
| `loopGuard` | true | Client-side repetition cut-off |
| `outputRepairs` | true | Parser repairs, tool name / argument correction |
| `guards` | true | Format re-asks, duplicate gate, forced closeout |
| `recordTraces` | true | Write `rwkv-trace.jsonl` (feeds the RWKV Mount tab) |
| `traceDir` | `''` | Empty = beside the DSH session logs |

---
