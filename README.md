# dsh-rwkv-mount

English | [简体中文](README.zh-CN.md)

Per-request **state / adapter hot-mounting** for RWKV-7, as a [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plugin.

Each user message is first classified by the **bare base model**, which picks the capability to install; the user's **original prompt** then runs on the mounted model:

```
User message
   ↓
① Route    bare base model + capability cards  →  one mount_capability call
   ↓
② Mount    per-request state_id / adapter_id
   ↓
③ Run      the mounted model answers the original prompt  →  tool loop / final answer
```

One base model, a set of 10–24 MB capability modules, assembled per request — instead of a full copy of the weights for every skill.

| | Many full models | This plugin |
|---|---|---|
| Add a capability | Train another full checkpoint | Train a few-tens-of-MB adapter |
| Switch capability | Restart the server with new weights | Per-request, same process |
| Store one capability | Several GB | 10–24 MB |
| Who chooses | The user, by hand | **The base model decides** (or you name it) |
| Prefix cache | Wiped on every switch | Survives while the mount is kept |

A **state** changes which initial state the model enters the task from; an **adapter** changes each layer's local weight mapping. For injecting one specific skill the adapter has far more capacity than the state — see [the measurements](docs/state-vs-adapter.md).

---

## Quick start

### 1. Backend

**Requires [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda)** — only it supports per-request `state_id` / `adapter_id`. llama.cpp's slot state is a conversation prefix cache, invalidated by a different prompt, so it cannot mount anything.

Download the release for your platform and run it:

```bash
./rwkv_lighting_cuda   --model-path /path/to/model.pth   --vocab-path ./rwkv_vocab_v20230424.txt   --host 127.0.0.1 --port 8010
```

### 2. Upload a state / register an adapter

```bash
# Initial state (≤512 MiB)
curl -X POST "http://127.0.0.1:8010/v1/state/upload" -F "file=@./my-state.pth"
# → {"state_id":"my-state-01a1086e-..."}

# MiSS adapter
curl -X POST "http://127.0.0.1:8010/v1/adapters"   -H "Content-Type: application/json"   -d '{"adapter_id":"svg","path":"/abs/path/adapter-final.pth"}'
```

> Restarting the server clears uploaded states and registered adapters; re-upload them.

### 3. Install the plugin

```bash
npm install && npm run build     # → lib/index.js + lib/client.js
```

In DSH Desktop: **Plugins → Add plugin**, enter this repository's URL or a local path, enable it, then open **Settings → RWKV Mount**.

### 4. Configure

Fill in the server address and upstream model id, then point `catalogPath` at a [capability card](docs/cards.md) JSON:

```bash
cp examples/capabilities.filled.json ~/rwkv/capabilities.json
# change the adapterId values to your server's ids, then point catalogPath at this file
```

Changes apply immediately. Press **Refresh status** in settings; seeing `N / M capabilities mountable` means the wiring is right.

---

## Three ways to mount

| Way | Where | Scope | Extra generations |
|---|---|---|---|
| **Message directive** | `@state:xxx` in the chat box | That one message | **0** |
| **Fixed mount** | Settings → 固定挂载 | Every message | **0** |
| **Capability routing** | Automatic | Fallback | 1 |

```
@mount:svg-graphics draw a cat
@state:state-01a2 @adapter:tables-final @scale:0.3 turn this into a table
@unmount what is 2+2
```

See [Three ways to mount](docs/mounting.md) for the full syntax.

---

## What you can do with it

- **Route by capability**: "draw a cat" installs the graphics capability, "turn this into a table" the table one, "hello" nothing.
- **Per-request hot mounting**: one loaded base model serves consecutive requests with different capabilities. No restart, no model swap.
- **Three ways to name the mount**: let the base model choose, pin one in settings, or override per message.
- **Capability cards are the configuration**: one JSON file describes what exists and what each mounts.
- **Verified before offered**: cards referencing ids the server does not have are withheld from the router.
- **Built-in trace viewer**: the "RWKV Mount" tab shows each request's routing choice, the resolved mount, and the exact bytes the model received.

---

## Known limits

- **One state and one adapter per request**: the server's interface takes single values; no multi-adapter stacking.
- **Server restarts clear states and adapters**: re-upload them; the plugin re-checks the inventory after a mount failure.
- **A state carries no record of the weights it was trained on**: the server validates structure only. A wrong state does not error — the output just degrades.
- **2.9B-class models understand semantics poorly**: they emit well-formed output consistently, but "draw a thermometer" may produce an unrelated shape. That is a base model limit, not a mounting bug.
- **No parallel tool calls** (RWKV emits one call per step).
- **Images and attachments** become `[image]` / `[file]` placeholders.
- **Training needs a base model at its original precision**: quantized bases are inference-only.
- **`adapterScale` defaults to the manifest's 1.0**: an adapter trained on a small corpus may over-fire; measure it and record the value in the card.

---

---

## Documentation

| Document | Contents |
|---|---|
| [Capability cards](docs/cards.md) | Fields, how to write descriptions, the `system` override |
| [Three ways to mount](docs/mounting.md) | Directives, fixed mount, priority |
| [When the mount is re-decided](docs/routing.md) | Re-route triggers, topic-shift detection |
| [Settings](docs/settings.md) | Every field and its default |
| [Training capabilities](docs/training.md) | Data sources, converters, byte rules, artifact checks |
| [State vs adapter](docs/state-vs-adapter.md) | Measurements and stacking results |
| [Troubleshooting](docs/troubleshooting.md) | Trace tab, on-disk format, symptoms |
| [Relationship to dsh-rwkv-plugin](docs/relationship.md) | Coexistence, provider id conflict |
| [Development](docs/development.md) | Bundling, tests, code layout |

---

## Credits

The idea comes from [From State Tuning and MiSS to Dynamic State & Adapter Loading](https://zhuanlan.zhihu.com/p/2084593015339991309) (Alic-Li) — "Base + State + Adapter = the model this request actually runs"; the engine and training tools are [rwkv_lightning_cuda](https://github.com/Alic-Li/rwkv_lightning_cuda); the plugin skeleton and wire protocol come from [dsh-rwkv-plugin](https://github.com/No-22-Github/dsh-rwkv-plugin); the model and method from [RWKV](https://github.com/BlinkDL/RWKV-LM) (Apache-2.0) and [MiSS](https://arxiv.org/abs/2409.15371).

Released under [MIT](LICENSE).
