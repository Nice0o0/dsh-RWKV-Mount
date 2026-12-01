// The router's blocked-call budget.
//
// Routing offers exactly one tool (`mount_capability`). When RWKV names anything
// else it cannot ever resolve: the retry prompt says "choose a different tool",
// and the only tools it can think of are near-synonyms of the one it just tried.
// Session-6bee2fe2 recorded `search` → `search_tool` → `search_tool` →
// `search_tool` across four generations of one routing stage, all rejected, and
// then mounted nothing anyway.
//
// `blockedRetries: 0` makes the first refusal final, which is what the stage's
// contract already says: a router that cannot decide mounts nothing.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideStep, DEFAULT_HARNESS } from '../src/core/agent.ts'
import { parseCardFile, resolveCatalog } from '../src/core/cards.ts'
import { mountTool, routerHistory, routerSystemPrompt, routeCapability } from '../src/core/router.ts'
import type { Generator, GenerateRequest, GenerateResult } from '../src/backend/generator.ts'

const cards = parseCardFile({
  version: 1,
  cards: [
    { id: 'neko', name: '猫娘', description: '角色扮演对话。', mount: { adapterId: 'neko' } },
    { id: 'svg-graphics', name: 'SVG', description: '把画图请求变成 SVG。', mount: { adapterId: 'svg' } },
  ],
})
const resolved = resolveCatalog(cards, { stateIds: [], adapterIds: ['neko', 'svg'] })
const ready = resolved.filter(entry => entry.status.kind === 'ready').map(entry => entry.card)

/** The mis-named tools session-6bee2fe2 actually produced, in order. */
const MISNAMES = ['search', 'search_tool', 'search_tool', 'search_tool', 'search_web']

/** Text that marks a request as the answer stage rather than a decision. */
const ANSWER_STAGE_MARKERS = [
  'Tool execution is complete and tools are now unavailable',
  'Answer the original current task in ordinary Markdown NOW',
  'tool calls are forbidden',
]

function isAnswerStage(prompt: string): boolean {
  return ANSWER_STAGE_MARKERS.some(marker => prompt.includes(marker))
}

/**
 * A router that never names the offered tool, only near-synonyms of a search
 * tool. Every call is rejected as unknown.
 */
function confusedRouter(): { generator: Generator; stats: { generations: number; decisions: number } } {
  const stats = { generations: 0, decisions: 0 }
  const generator: Generator = {
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      stats.generations++
      // Answer-stage requests get prose; decisions get a bad tool name.
      if (isAnswerStage(request.prompt)) {
        return { text: ' 不好意思，我没法确定要挂载哪个能力。', finish: 'stop' }
      }
      stats.decisions++
      const name = MISNAMES[Math.min(stats.decisions - 1, MISNAMES.length - 1)]!
      return {
        text: `<tool_call>{"name":"${name}","arguments":{"query":"rwkv"}}</tool_call>`,
        finish: 'stop',
        stop: '</tool_call>',
      }
    },
  }
  return { generator, stats }
}

/**
 * The routing config the way `mountedStep` builds it: thinking forced off (a
 * routing decision is one token of judgement, and the base model reasons least
 * reliably), and both retry budgets at zero. Passing DEFAULT_HARNESS directly
 * would leave `thinking: 'full'`, so the prompt would end with `Assistant: <think`
 * and a call emitted without a think block would parse as unclosed reasoning.
 */
const ROUTING_CONFIG = { ...DEFAULT_HARNESS, thinking: 'off' as const, protocolRetries: 0, blockedRetries: 0 }

test('the router offers exactly one tool', () => {
  const tools = [mountTool(ready)]
  assert.equal(tools.length, 1)
  assert.equal(tools[0]!.name, 'mount_capability')
})

test('a mis-named routing call is not retried', async () => {
  const { generator, stats } = confusedRouter()
  const decision = await routeCapability({
    task: '搜索一下 rwkv 相关内容',
    resolved,
    generator,
    config: ROUTING_CONFIG,
  })
  // The stage declines instead of mounting something random.
  assert.equal(decision.card, undefined)
  assert.equal(decision.via, 'exit')
  // One decision attempt. The refusal is final, so no near-synonym hunt runs;
  // before the fix this was four. The remaining generation is the closeout that
  // turns the refusal into text.
  assert.equal(stats.decisions, 1, `router made ${stats.decisions} decision attempts`)
  assert.ok(decision.generations <= 2, `router spent ${decision.generations} generations`)
})

test('the router still mounts on a valid call', async () => {
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      return {
        text: '<tool_call>{"name":"mount_capability","arguments":{"id":"svg-graphics","reason":"画图请求"}}</tool_call>',
        finish: 'stop',
        stop: '</tool_call>',
      }
    },
  }
  const decision = await routeCapability({
    task: '画一只猫',
    resolved,
    generator,
    config: ROUTING_CONFIG,
  })
  assert.equal(decision.card?.id, 'svg-graphics')
  assert.equal(decision.via, 'model')
})

test('the routing config keeps thinking off', () => {
  // The reason the tests above pass a helper rather than DEFAULT_HARNESS.
  assert.equal(ROUTING_CONFIG.thinking, 'off')
  assert.equal(ROUTING_CONFIG.blockedRetries, 0)
})

test('the task stage still retries a blocked call', async () => {
  // The router's zero must not become the harness default: in a task the tool
  // list is real, so a mis-named call has aliases worth trying.
  let attempts = 0
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      attempts++
      return { text: '<tool_call>{"name":"not_a_real_tool","arguments":{}}</tool_call>', finish: 'stop', stop: '</tool_call>' }
    },
  }
  const tool = { ...mountTool(ready), name: 'web_search', dshName: 'web_search' }
  await decideStep({
    history: [{ kind: 'user', text: '搜索 rwkv' }],
    tools: [tool],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })
  // DEFAULT_BLOCKED_RETRIES is 3, so several attempts happen before the closeout.
  assert.ok(attempts > 1, `expected retries in the task stage, got ${attempts}`)
})

test('blockedRetries 0 also stops the task stage when configured', async () => {
  let attempts = 0
  let answerStageCalls = 0
  const generator: Generator = {
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      if (isAnswerStage(request.prompt)) {
        answerStageCalls++
        return { text: ' 我不知道。', finish: 'stop' }
      }
      attempts++
      return { text: '<tool_call>{"name":"not_a_real_tool","arguments":{}}</tool_call>', finish: 'stop', stop: '</tool_call>' }
    },
  }
  const tool = { ...mountTool(ready), name: 'web_search', dshName: 'web_search' }
  await decideStep({
    history: [{ kind: 'user', text: '搜索 rwkv' }],
    tools: [tool],
    config: { ...DEFAULT_HARNESS, thinking: 'off', blockedRetries: 0 },
    generator,
  })
  // One decision attempt is refused; the closeout that follows is the answer
  // stage, not another decision.
  assert.equal(attempts, 1, `expected exactly one decision attempt, got ${attempts}`)
  assert.ok(answerStageCalls >= 1, 'the refusal should be turned into an answer')
})

test('the routing prompt only offers the mount tool name', () => {
  // Guards the other half: if the catalog ever grew a second tool, a mis-named
  // call would become resolvable and the zero budget would be wrong.
  const prompt = routerSystemPrompt(ready, 'neko: 猫娘\nsvg-graphics: SVG')
  assert.match(prompt, /mount_capability/)
  assert.doesNotMatch(prompt, /"name":"web_search"/)
  assert.deepEqual(routerHistory('画一只猫'), [{ kind: 'user', text: '画一只猫' }])
})
