# Development

English | [简体中文](development.zh-CN.md) | [Back to README](../README.en.md)

Bundling, tests, script inventory and module layout.

---

```bash
npm run build                        # bundle host + client
npm test                             # unit tests (109 tests)

node scripts/mock-lightning.ts       # fake backend, for GPU-less self-testing
node scripts/route-probe.ts ...      # routing accuracy probe
node scripts/live-check.ts ...       # end-to-end against a real server
node scripts/health-check.ts ...     # artifact health check
node scripts/persona-check.ts ...    # persona capability check
node scripts/ab-system-lock.ts ...   # state vs adapter comparison
node scripts/capture-prompt.ts ...   # capture the exact prompt bytes
```

### Layout

```
src/
  core/
    cards.ts         capability card parsing / validation / rendering
    router.ts        the routing step (one decideStep + mount_capability)
    dispatch.ts      when to re-route, and when not to (pure, fully tested)
    directives.ts    @ directive parsing (pure functions, fully tested)
    mounted-step.ts  route → mount → run
    inventory.ts     /v1/state/list + /v1/adapters cache
    agent.ts         ← reused from dsh-rwkv-plugin
    parse.ts         ← reused (11 parser repairs)
    policy.ts        ← reused
    prompt.ts        ← reused (byte-level wire format)
    worklist.ts      ← reused (context folding)
  backend/
    generator.ts     GenerateRequest carries a `mount`
    lightning.ts     /v1/batch/completions with per-request state_id/adapter_id
  adapter.ts         DSH provider, per-session mount memory
  index.ts           plugin entry + settings schema
  routes.ts          /api/rwkv-mount/catalog + /traces
  client/            settings page + trace tab
scripts/             dataset conversion, artifact checks, end-to-end verification
```

> Any change that alters the router's prompt bytes (`ROUTER_INSTRUCTIONS` in `router.ts`, `describeCard` in `cards.ts`) must be followed by a `route-probe.ts` comparison.

---
