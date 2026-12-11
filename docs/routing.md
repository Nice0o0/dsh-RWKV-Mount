# When the mount is re-decided

English | [简体中文](routing.zh-CN.md) | [Back to README](../README.en.md)

Default: route once on the first message, then keep the mount. One route costs a generation, and switching invalidates the server's prefix cache.

---

Default: **route once on the first message, then keep the mount.** One route costs an extra generation, and switching the mount invalidates the server's prefix cache.

| Trigger | When |
|---|---|
| `first` | The session's first message |
| `cleared` | First message after the session mount was cleared |
| `explicit` | An explicit request to switch ("switch to the tables capability") or `routeEveryMessage` is on |
| `topic-shift` | The new message's topic is too far from the mounted capability |
| `mount-unavailable` | The mounted state/adapter disappeared from the server |
| `directive` | The message carried an `@` directive, or a fixed mount is set |
| `retry` | The last route failed (backend unreachable) or `refreshEveryMessages` elapsed |

> Bare acknowledgements and greetings short-circuit directly with `via: "filler"` without spending a routing generation.
> Edit instructions like "change it to blue" do **not** re-route — only a switch verb adjacent to a capability word (capability/mode/adapter/state) counts.

| Setting | Default | Meaning |
|---|---|---|
| `routeEveryMessage` | false | Route every message |
| `routeOnTopicShift` | true | Re-route on topic change |
| `topicShiftThreshold` | 0.05 | Jaccard similarity of content bigrams below which the topic counts as changed |
| `refreshEveryMessages` | 0 | Re-route every N messages; 0 disables |

---
