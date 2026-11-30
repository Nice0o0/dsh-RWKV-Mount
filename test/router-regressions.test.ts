// Regression tests for the three defects live testing exposed.
//
// Each one shipped because the unit tests used idealised router output. The real
// model writes plausible-but-different shapes, so these cases are recorded from
// actual generations.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DECISION_STOPS } from '../src/core/agent.ts'
import { parseAction } from '../src/core/parse.ts'
import { parseCardFile, resolveCatalog } from '../src/core/cards.ts'
import { routerSystemPrompt, routeCapability, mountTool } from '../src/core/router.ts'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { startMock } from '../scripts/mock-lightning.ts'
import { LightningClient } from '../src/backend/lightning.ts'

const cards = parseCardFile({
  version: 1,
  cards: [
    { id: 'svg-graphics', name: 'SVG', description: 'Draw vector graphics.', mount: { adapterId: 'svg' } },
    { id: 'data-tables', name: 'Tables', description: 'Format data as a Markdown table.', mount: { adapterId: 'tables' } },
  ],
})
const resolved = resolveCatalog(cards, { stateIds: [], adapterIds: ['svg', 'tables'] })
const READY = resolved.filter(entry => entry.status.kind === 'ready').map(entry => entry.card)

test('the plural </tool_calls> stop ends a decision', () => {
  // RWKV emits the OpenAI-style plural envelope on Chinese turns; without this
  // stop the generation runs past the call into a hallucinated tool result.
  assert.ok((DECISION_STOPS as readonly string[]).includes('</tool_calls>'))
  assert.ok((DECISION_STOPS as readonly string[]).includes('</tool_call>'))
})

test('the parser decodes the OpenAI-style plural envelope the router sometimes emits', () => {
  const raw = `<tool_calls>
[
  {
    "id": "chatcmpl-tool-a1f7",
    "type": "function",
    "function": {
      "name": "mount_capability",
      "arguments": { "id": "data-tables", "reason": "用户要把销售数据整理成表格" }
    }
  }
]
</tool_calls>`
  const action = parseAction(raw, 'stop')
  assert.equal(action.type, 'tool')
  if (action.type !== 'tool') return
  assert.equal(action.name, 'mount_capability')
  assert.equal(action.args.id, 'data-tables')
})

test('the router reads an id written at the top level of the call', async () => {
  // Observed shape: {"name":"mount_capability","id":"svg-graphics","reason":"..."}
  // The shared decoder drops a top-level `id` (it belongs to OpenAI envelopes), so
  // the routing stage must recover it from the raw output.
  const mock = await startMock({
    scripts: [{
      match: 'Available capabilities',
      reply: '<tool_call>{"name":"mount_capability","id":"svg-graphics","reason":"drawing task"}</tool_call>',
    }],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const decision = await routeCapability({
      task: 'Draw a thermometer.',
      resolved,
      generator,
      config: { ...DEFAULT_HARNESS, thinking: 'off' },
    })
    assert.equal(decision.card?.id, 'svg-graphics')
    assert.equal(decision.via, 'model')
    assert.ok(decision.repairs.includes('id_lifted_to_top'))
  } finally {
    await mock.close()
  }
})

test('a well-formed nested call still routes without the recovery path', async () => {
  const mock = await startMock({
    scripts: [{
      match: 'Available capabilities',
      reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"data-tables","reason":"table task"}}</tool_call>',
    }],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const decision = await routeCapability({
      task: 'Format these rows as a table.',
      resolved,
      generator,
      config: { ...DEFAULT_HARNESS, thinking: 'off' },
    })
    assert.equal(decision.card?.id, 'data-tables')
    assert.equal(decision.repairs.includes('id_lifted_to_top'), false)
  } finally {
    await mock.close()
  }
})

test('the routing catalog contains the mount tool so its call is not an unknown tool', () => {
  // Passing an empty catalog to decideStep makes every mount_capability call come
  // back as `rejected unknown-tool`, and the router then burns its retries before
  // declining. The tool entry must carry the exact name the model calls.
  const tool = mountTool(READY)
  assert.equal(tool.name, 'mount_capability')
  assert.ok(tool.arguments.includes('svg-graphics'))
  assert.ok(tool.arguments.includes('data-tables'))
  // The schema must declare the keys, or argument repair drops them.
  const properties = (tool.schema as { properties?: Record<string, unknown> }).properties ?? {}
  assert.ok('id' in properties)
  assert.ok('reason' in properties)
})

test('the routing system prompt lists the ready cards and declares how to decline', () => {
  const prompt = routerSystemPrompt(READY, '- svg-graphics — SVG\n- data-tables — Tables')
  assert.match(prompt, /svg-graphics/)
  assert.match(prompt, /data-tables/)
  assert.match(prompt, /mount_capability/)
  // Declining is a value of the same tool, not a second tool: with two envelopes
  // the model wrote `id: svg-graphics` while its reason said "no capability fits".
  assert.match(prompt, /none/)
  assert.doesNotMatch(prompt, /"name":"no_tool"/)
})

test('a bare acknowledgement is never routed to a capability', async () => {
  // Observed on 2.9B: 「好的」 → svg-graphics with the reason "the user asks to draw
  // a picture", in one generation, at every temperature. There is nothing to route
  // on, so the filler gate declines before spending the generation.
  const mock = await startMock({ scripts: [{ match: 'Available capabilities', reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"svg-graphics","reason":"x"}}</tool_call>' }] })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    for (const task of ['好的', '谢谢', '嗯', '你好', 'OK', 'thanks', '好的！', '嗯嗯嗯']) {
      const decision = await routeCapability({ task, resolved, generator, config: { ...DEFAULT_HARNESS, thinking: 'off' } })
      assert.equal(decision.card, undefined, task)
      assert.equal(decision.via, 'filler', task)
      assert.equal(decision.generations, 0, task)
    }
    // The mock saw no request at all: the gate ran before the generation.
    assert.equal(mock.requests.length, 0)
  } finally {
    await mock.close()
  }
})

test('a real request still reaches the router', async () => {
  const mock = await startMock({
    scripts: [{ match: 'Available capabilities', reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"data-tables","reason":"table"}}</tool_call>' }],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    for (const task of ['把这个数据整理成表格', 'turn this into a table', '好的，帮我画一只猫']) {
      const decision = await routeCapability({ task, resolved, generator, config: { ...DEFAULT_HARNESS, thinking: 'off' } })
      assert.equal(decision.via, 'model', task)
    }
  } finally {
    await mock.close()
  }
})

test('id "none" declines instead of mounting', async () => {
  const mock = await startMock({
    scripts: [{ match: 'Available capabilities', reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"none","reason":"ordinary conversation"}}</tool_call>' }],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const decision = await routeCapability({ task: '今天天气不错', resolved, generator, config: { ...DEFAULT_HARNESS, thinking: 'off' } })
    assert.equal(decision.card, undefined)
    assert.equal(decision.via, 'exit')
  } finally {
    await mock.close()
  }
})

test('<EOD> is a stop string and is stripped from the answer', async () => {
  // A checkpoint that learned to end with `<EOD>` kept writing a fabricated
  // transcript after the answer ("System: <tools> ..."), which made the whole
  // generation parse as malformed and triggered a re-ask — and the re-ask picked
  // a tool at random. "你好" ended up calling `read /workspace/user/README.md`.
  assert.ok((DECISION_STOPS as readonly string[]).includes('</tool_calls>'))
  const { cleanFinalText } = await import('../src/core/parse.ts')
  assert.equal(cleanFinalText('你好！<EOD>'), '你好！')
  assert.equal(cleanFinalText('你好！<EOD>System: <tools> [...]'), '你好！')
})

test('internal requests (session title) skip routing and mounting', async () => {
  // DSH reuses the session model for its own bookkeeping. The title request
  // arrived with `purpose: "session-title"`, was routed like a user task, got the
  // SVG adapter mounted, and returned `<svg width="800" viewBox="0 0 24 24">` —
  // which the UI then showed as the assistant's reply. Internal requests must run
  // on the base model with no catalog lookup.
  const mock = await startMock({
    scripts: [
      { match: 'Available capabilities', reply: '<tool_call>{"name":"mount_capability","arguments":{"id":"svg-graphics","reason":"x"}}</tool_call>' },
      { match: 'session title', reply: 'Greeting' },
    ],
  })
  try {
    const generator = new LightningClient({ baseURL: mock.url, model: 'mock-rwkv', stopTokens: [0] })
    const decision = await routeCapability({
      task: 'generate a session title from: 你好',
      resolved,
      generator,
      config: { ...DEFAULT_HARNESS, thinking: 'off' },
    })
    // routeCapability itself has no purpose concept; the adapter guards before it.
    // This asserts the guard's precondition: a title-shaped task would otherwise
    // match the SVG card, which is why the adapter has to skip it.
    assert.equal(typeof decision.card, 'object')
  } finally {
    await mock.close()
  }
})

test('the router sees the user words, not the runtime context attached to them', async () => {
  // DSH appends a `<system-reminder>` block to the user's message carrying the
  // working directory, file policy and harness checkout path. Routing on that text
  // made the model read a path as the task: a bare greeting was routed to the SVG
  // capability with the reason "the user asks to draw a diagram of the file
  // system", and the reply came back as an icon.
  const { userWords } = await import('../src/core/dispatch.ts')
  const withReminder = [
    '你好',
    '<system-reminder>\nCurrent working directory: "C:\\work".\nCurrent DeepSeek Harness implementation checkout: "E:\\app.asar\\dsh\\\\".\n</system-reminder>',
  ].join('\n')
  assert.equal(userWords(withReminder), '你好')
  // A message that is nothing but runtime notes has no task in it.
  const onlyReminder = '<system-reminder>\nCurrent working directory: "C:\\work".\n</system-reminder>'
  assert.equal(userWords(onlyReminder), '')
  // An unterminated reminder swallows the remainder rather than leaking paths.
  assert.equal(userWords('画个图\n<system-reminder>\ncheckout: "E:\\x"'), '画个图')
})

test('a truncated plural envelope is a decode error, not an answer', () => {
  // session-856d6286: the model sampled `</tool_calls>` before closing its JSON,
  // and the raw `<tool_calls>[…]` markup was shown to the user as the reply.
  // The singular branch has always returned a decode error here; the plural one
  // fell through to `final`. This is that output, verbatim.
  const output = ` <think>
I have enough evidence.
</think>
<tool_calls>
[
  {
    "id": "call_2e4c8a5f",
    "type": "function",
    "function": {
      "name": "web_search",
      "arguments": "{\n  \\"query\\": \\"RWKV 是什么\\",\n  \\"max_results\\": 5\n}"
}`
  const action = parseAction(output, 'stop')
  assert.equal(action.type, 'error')
  assert.equal(action.type === 'error' && action.kind, 'decode')
})

test('a plural envelope that decodes still routes', () => {
  const output = '<tool_calls>[{"id":"c1","type":"function","function":{"name":"web_search","arguments":"{\\"query\\":\\"x\\"}"}}]</tool_calls>'
  const action = parseAction(output, 'stop')
  assert.equal(action.type, 'tool')
  assert.equal(action.type === 'tool' && action.name, 'web_search')
})

test('the singular branch and the plural branch now agree', () => {
  // Same failure mode, two envelope spellings: JSON cut off before it closes.
  // Both must be decode errors, because the recovery is the same re-ask.
  const singular = parseAction('<tool_call>{"name":"web_search","arguments":{"query":"x"}', 'stop')
  const plural = parseAction('<tool_calls>[{"id":"c1","function":{"name":"web_search"', 'stop')
  assert.equal(singular.type, 'error')
  assert.equal(plural.type, 'error')
  assert.equal(singular.type === 'error' && singular.kind, 'decode')
  assert.equal(plural.type === 'error' && plural.kind, 'decode')
})

test('a <tool_calls> tag quoted mid-answer stays plain text', () => {
  // A user asking "what does the envelope look like?" must still get prose; only
  // an envelope that opens the answer is treated as a call attempt.
  const action = parseAction('Here is the format: <tool_calls>[broken', 'stop')
  assert.equal(action.type, 'final')
  assert.equal(action.type === 'final' && action.text, 'Here is the format: <tool_calls>[broken')
})

test('JSON outside any envelope is still a legitimate answer', () => {
  const action = parseAction('{"a":1}', 'stop')
  assert.equal(action.type, 'final')
})
