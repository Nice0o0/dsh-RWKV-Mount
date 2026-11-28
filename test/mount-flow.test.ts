// End-to-end: user message -> base model routes -> mount applied -> task runs
// on the mounted model.
//
// The assertions are about the requests that actually reached the backend, not
// about internal state, because that is the only observable proof that a mount
// took effect.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LightningClient } from '../src/backend/lightning.ts'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { parseCardFile } from '../src/core/cards.ts'
import { mountedStep } from '../src/core/mounted-step.ts'
import type { HistoryItem } from '../src/core/policy.ts'
import { MOUNT_TOOL_NAME } from '../src/core/router.ts'
import { startMock } from '../scripts/mock-lightning.ts'

const catalog = parseCardFile({
  version: 1,
  cards: [
    {
      id: 'svg-graphics',
      name: 'SVG graphics',
      description: 'Draw vector graphics as SVG markup from a textual description.',
      tags: ['svg', 'draw', 'graphics', '画图'],
      mount: { stateId: 'state-svg' },
    },
    {
      id: 'data-tables',
      name: 'Data tables',
      description: 'Turn numbers into Markdown tables with a short conclusion.',
      tags: ['table', '数据', '表格'],
      mount: { adapterId: 'adapter-tables', adapterScale: 0.8 },
    },
    {
      id: 'both',
      name: 'Combined',
      description: 'A state and an adapter together.',
      mount: { stateId: 'state-svg', adapterId: 'adapter-tables' },
    },
  ],
})

const states = ['state-svg']
const adapters = ['adapter-tables']

function harness() {
  return { ...DEFAULT_HARNESS, thinking: 'off' as const }
}

function historyOf(task: string): HistoryItem[] {
  return [{ kind: 'user', text: task }]
}

/** Router reply that mounts `cardId`. */
function routeTo(cardId: string): string {
  return `<tool_call>{"name":"${MOUNT_TOOL_NAME}","arguments":{"id":"${cardId}","reason":"test"}}</tool_call>`
}

test('routes on the bare base model, then runs the task with the chosen state mounted', async () => {
  const task = '画一只在骑自行车的鹈鹕'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      // The routing prompt carries the catalog; the task prompt does not.
      { match: 'Available capabilities', reply: routeTo('svg-graphics') },
      { match: task, reply: 'Assistant: <think></think><svg><circle r="4"/></svg>' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.cardId, 'svg-graphics')
    assert.equal(result.mount.trigger, 'first')
    assert.deepEqual(result.decision.type, 'final')

    // Two requests: the route on the bare base model, the task on the mount.
    assert.equal(mock.requests.length, 2)
    const [route, run] = mock.requests
    assert.match(route!.contents[0]!, /Available capabilities/)
    assert.equal(route!.stateId, undefined, 'the router must not run on a mounted capability')
    assert.equal(route!.adapterId, undefined)
    assert.match(run!.contents[0]!, new RegExp(task.replace(/[()]/g, '\\$&')))
    assert.equal(run!.stateId, 'state-svg', 'the task must run with the routed state')
    assert.equal(run!.adapterId, undefined)
  } finally {
    await mock.close()
  }
})

test('an adapter card mounts the adapter with its scale and no state', async () => {
  const task = '把上季度数据整理成表格'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: routeTo('data-tables') },
      { match: task, reply: 'Assistant: <think></think>| a | b |' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.cardId, 'data-tables')
    const run = mock.requests[1]!
    assert.equal(run.adapterId, 'adapter-tables')
    assert.equal(run.adapterScale, 0.8)
    assert.equal(run.stateId, undefined)
  } finally {
    await mock.close()
  }
})

test('a card naming both mounts both', async () => {
  const task = 'combine them'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: routeTo('both') },
      { match: task, reply: 'Assistant: <think></think>ok' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.cardId, 'both')
    const run = mock.requests[1]!
    assert.equal(run.stateId, 'state-svg')
    assert.equal(run.adapterId, 'adapter-tables')
  } finally {
    await mock.close()
  }
})

test('the second message keeps the mount instead of paying for another route', async () => {
  const first = '画一个三角形'
  const second = '再画一个正方形'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: routeTo('svg-graphics') },
      { match: first, reply: 'Assistant: <think></think><svg>tri</svg>' },
      { match: second, reply: 'Assistant: <think></think><svg>rect</svg>' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const base = {
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
    }
    const one = await mountedStep({ ...base, history: historyOf(first), task: first, sessionState: {} })
    const two = await mountedStep({
      ...base,
      history: [...historyOf(first), { kind: 'assistant' as const, text: ': <svg>tri</svg>' }, { kind: 'user' as const, text: second }],
      task: second,
      sessionState: one.sessionState,
    })
    assert.equal(two.mount.trigger, 'keep')
    assert.equal(two.mount.cardId, 'svg-graphics')
    assert.equal(two.mount.generations, 0, 'a kept mount must not spend a routing generation')
    // 1 route + 1 task, then 1 task only.
    assert.equal(mock.requests.length, 3)
    assert.equal(mock.requests[2]!.stateId, 'state-svg')
  } finally {
    await mock.close()
  }
})

test('no_tool mounts nothing and the task runs on the bare base model', async () => {
  const task = '你好，今天天气不错'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: `<tool_call>{"name":"no_tool","arguments":{"reason":"chat"}}</tool_call>` },
      { match: task, reply: 'Assistant: <think></think>是呀' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.cardId, '')
    assert.equal(result.mount.via, 'exit')
    const run = mock.requests[1]!
    assert.equal(run.stateId, undefined)
    assert.equal(run.adapterId, undefined)
  } finally {
    await mock.close()
  }
})

test('a card whose files are gone is never offered to the router', async () => {
  const task = '画一只猫'
  const mock = await startMock({
    // Neither state-svg nor adapter-tables exists on this server.
    states: [],
    adapters: [],
    scripts: [{ match: task, reply: 'Assistant: <think></think>plain' }],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: [], adapterIds: [] },
      sessionState: {},
    })
    assert.equal(result.mount.via, 'no-cards')
    assert.equal(result.mount.cardId, '')
    // No routing generation was spent: only the task ran.
    assert.equal(mock.requests.length, 1)
    assert.equal(mock.requests[0]!.contents[0]!.includes('Available capabilities'), false)
  } finally {
    await mock.close()
  }
})

test('an unknown capability id declines instead of mounting something else', async () => {
  const task = '随便做点什么'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: routeTo('does-not-exist') },
      { match: task, reply: 'Assistant: <think></think>ok' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.cardId, '')
    assert.equal(result.mount.via, 'exit')
    assert.match(result.mount.reason, /unknown id/)
    assert.equal(mock.requests[1]!.stateId, undefined)
  } finally {
    await mock.close()
  }
})

test('a backend failure during routing degrades to the base model, not a failed turn', async () => {
  const task = '画一只鸟'
  const mock = await startMock({ states, adapters, scripts: [{ match: task, reply: 'Assistant: <think></think>ok' }] })
  const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
  // First call (routing) throws; the task call succeeds.
  let calls = 0
  const flaky = {
    generate: (request: Parameters<typeof generator.generate>[0], onDelta?: (text: string) => void) => {
      if (calls++ === 0) return Promise.reject(new Error('connection reset'))
      return generator.generate(request, onDelta)
    },
  }
  try {
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator: flaky,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
    })
    assert.equal(result.mount.via, 'failed')
    assert.equal(result.mount.cardId, '')
    assert.equal(result.decision.type, 'final', 'the task still answered')
  } finally {
    await mock.close()
  }
})

test('the routing prompt exposes only ids that can be mounted', async () => {
  const task = 'do something'
  const mock = await startMock({
    states: ['state-svg'],
    adapters: [], // data-tables is unavailable
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: ['state-svg'], adapterIds: [] },
      sessionState: {},
    })
    const routePrompt = mock.requests[0]!.contents[0]!
    assert.match(routePrompt, /svg-graphics/)
    assert.doesNotMatch(routePrompt, /data-tables/, 'a card with a missing adapter is withheld')
    // `both` needs state-svg (present) and adapter-tables (missing), so it is
    // half-available and must be withheld too: mounting it would fail at the
    // adapter and cost the turn.
    assert.doesNotMatch(routePrompt, /\bboth\b/, 'a partly-available card is withheld')
  } finally {
    await mock.close()
  }
})

test('a @mount directive bypasses the router and mounts the named card', async () => {
  // The router would decline a bare "hi"; the directive says to mount anyway, so
  // no routing generation should run at all.
  const task = 'hi'
  const mock = await startMock({ states, adapters, scripts: [{ match: task, reply: 'Assistant: <think></think>hello' }] })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
      directive: { none: false, cardId: 'svg-graphics' },
    })
    assert.equal(result.mount.cardId, 'svg-graphics')
    assert.equal(result.mount.trigger, 'directive')
    assert.equal(result.mount.generations, 0, 'a directive spends no routing generation')
    // Only the task ran.
    assert.equal(mock.requests.length, 1)
    assert.equal(mock.requests[0]!.stateId, 'state-svg')
  } finally {
    await mock.close()
  }
})

test('a @state/@adapter directive mounts exactly what it names', async () => {
  const task = 'hello'
  const mock = await startMock({ states, adapters, scripts: [{ match: task, reply: 'Assistant: <think></think>ok' }] })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
      directive: { none: false, stateId: 'state-svg', adapterId: 'adapter-tables', adapterScale: 0.4 },
    })
    assert.equal(result.mount.trigger, 'directive')
    const run = mock.requests[0]!
    assert.equal(run.stateId, 'state-svg')
    assert.equal(run.adapterId, 'adapter-tables')
    assert.equal(run.adapterScale, 0.4)
  } finally {
    await mock.close()
  }
})

test('@unmount runs the bare base model even when a card is mounted', async () => {
  const task = 'hello'
  const mock = await startMock({ states, adapters, scripts: [{ match: task, reply: 'Assistant: <think></think>ok' }] })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: { cardId: 'svg-graphics', routedOn: 'earlier' },
      directive: { none: true },
    })
    assert.equal(result.mount.cardId, '')
    assert.equal(result.mount.trigger, 'directive')
    assert.equal(mock.requests[0]!.stateId, undefined)
    // The session keeps its earlier mount: a one-off directive does not persist.
    assert.equal(result.sessionState.cardId, 'svg-graphics')
  } finally {
    await mock.close()
  }
})

test('a settings-level fixed mount pins every request and bypasses the router', async () => {
  // "Just always use this" — the switch a user flips when they do not want the
  // router involved at all. Delivered to mountedStep the way the adapter does.
  const task = 'hello'
  const mock = await startMock({ states, adapters, scripts: [{ match: task, reply: 'Assistant: <think></think>ok' }] })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
      directive: { none: false, stateId: 'state-svg', adapterId: 'adapter-tables', adapterScale: 0.5 },
    })
    assert.equal(result.mount.trigger, 'directive')
    assert.equal(result.mount.generations, 0, 'a fixed mount spends no routing generation')
    const run = mock.requests[0]!
    assert.equal(run.stateId, 'state-svg')
    assert.equal(run.adapterId, 'adapter-tables')
    assert.equal(run.adapterScale, 0.5)
  } finally {
    await mock.close()
  }
})

test('the router generation can itself run on a mount', async () => {
  // Routing on a bare base model is the least format-stable configuration; a
  // checkpoint that reliably emits tool calls makes a better router.
  const task = '画一只猫'
  const mock = await startMock({
    states,
    adapters,
    scripts: [
      { match: 'Available capabilities', reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"svg-graphics","reason":"drawing"}}</tool_call>' },
      { match: task, reply: 'Assistant: <think></think><svg/>' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const result = await mountedStep({
      history: historyOf(task),
      task,
      tools: [],
      config: harness(),
      generator,
      cards: catalog,
      inventory: { stateIds: states, adapterIds: adapters },
      sessionState: {},
      routerMount: { adapterId: 'adapter-tables' },
    })
    assert.equal(result.mount.cardId, 'svg-graphics')
    // The routing request carried the router mount; the task request carried the
    // routed one.
    assert.equal(mock.requests[0]!.adapterId, 'adapter-tables')
    assert.equal(mock.requests[1]!.stateId, 'state-svg')
  } finally {
    await mock.close()
  }
})
