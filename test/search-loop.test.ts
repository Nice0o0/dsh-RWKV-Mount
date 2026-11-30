// Replays the exact loop from session-120e28ea against a scripted backend.
//
// The mock answers every decision with a *fresh* web_search query, which is what
// 2.9B actually did — four searches, four different wordings. The duplicate gate
// is useless here (a new query means a new call key), so the turn only ends if
// the per-turn retrieval budget fires.
//
// The loop is driven the way DSH drives it: one `decideStep` per request, with
// the executed call and its result appended to the history in between. That is
// what makes the budget work at all — `analyzeTurn` rebuilds its counts from
// history on every request, so "per turn" means "over the whole conversation".

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideStep, DEFAULT_HARNESS, type StepResult } from '../src/core/agent.ts'
import { DEFAULT_SEARCH_CALL_BUDGET } from '../src/core/defaults.ts'
import { SEARCH_BUDGET_REMINDER, type HistoryItem } from '../src/core/policy.ts'
import type { WireTool } from '../src/core/tools.ts'
import type { Generator, GenerateRequest, GenerateResult } from '../src/backend/generator.ts'

// The real mapping declares `queries`, not `query`: the alias table rewrites a
// model-written `query` into `queries`, and `repairNativeValues` drops any key
// the schema does not declare. A one-key `query` schema would silently discard
// the argument, which is not what the product does.
const webSearch: WireTool = {
  name: 'web_search',
  description: 'Search the public web and return titles, URLs, snippets, and source IDs.',
  arguments: '{"query":"search query"}',
  dshName: 'web_search',
  schema: { properties: { queries: { type: 'array', items: { type: 'string' } } } },
  native: true,
  toDsh: args => ({ queries: Array.isArray(args.queries) ? args.queries : [String(args.query ?? '')] }),
  fromDsh: args => ({ query: Array.isArray(args.queries) ? args.queries.join(' ') : args.queries }),
}

/** Reworded queries, taken from the loop that never ended. */
const QUERIES = [
  '猫咪服装 可爱 穿着',
  '猫诗 诗歌 猫咪 诗词',
  '猫诗 写一首关于猫的诗',
  '猫诗 关于猫的诗 猫的诗 关于猫的诗句',
  '再来一个新的说法',
  '还有一个说法',
]

/**
 * Answers every decision with the next search query, and every answer-stage
 * request with prose.
 *
 * The answer stage is detected by its staging text, not by the budget reminder:
 * the closeout runs the answer stage *after* the refused call, so a marker that
 * matched the reminder would still be answering the closeout's own decision turn.
 */
function alwaysSearching(): { generator: Generator; stats: { searched: number; generations: number } } {
  const stats = { searched: 0, generations: 0 }
  const ANSWER_STAGE = [
    'tool calls are forbidden',
    'Search is unavailable',
    'Answer the current task',
    'This is your final answer',
    'using the Tool results above',
  ]
  const generator: Generator = {
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      stats.generations++
      if (ANSWER_STAGE.some(marker => request.prompt.includes(marker))) {
        return { text: ' 可以的，我可以调用工具。', finish: 'stop' }
      }
      const q = QUERIES[Math.min(stats.searched, QUERIES.length - 1)]!
      stats.searched++
      return {
        text: `<tool_call>{"name":"web_search","arguments":{"query":"${q}"}}</tool_call>`,
        finish: 'stop',
        stop: '</tool_call>',
      }
    },
  }
  return { generator, stats }
}

/** Runs steps until the harness answers, the way DSH does across requests. */
async function runTurn(generator: Generator, maxRequests = 40): Promise<{ steps: StepResult[]; history: HistoryItem[] }> {
  const history: HistoryItem[] = [{ kind: 'user', text: '你可以调用工具吗' }]
  const steps: StepResult[] = []
  for (let request = 0; request < maxRequests; request++) {
    const step = await decideStep({
      history,
      tools: [webSearch],
      config: { ...DEFAULT_HARNESS, thinking: 'off', maxSteps: 30 },
      generator,
    })
    steps.push(step)
    if (step.decision.type !== 'tool') return { steps, history }
    const id = `call-${request}`
    history.push({ kind: 'call', id, name: step.decision.tool.name, args: step.decision.args })
    history.push({ kind: 'result', id, name: step.decision.tool.name, ok: true, text: 'some search results' })
  }
  return { steps, history }
}

test('a turn that keeps re-searching is closed out by the retrieval budget', async () => {
  const { generator, stats } = alwaysSearching()
  const { steps } = await runTurn(generator)

  const last = steps[steps.length - 1]!
  assert.equal(last.decision.type, 'final')
  assert.ok(last.decision.type === 'final')
  assert.match(last.decision.text, /我可以调用工具/)
  // Budget + 1: the third call is proposed, refused, and the closeout asks for
  // prose. The point is that it stops at 3 instead of running to maxSteps.
  assert.equal(stats.searched, DEFAULT_SEARCH_CALL_BUDGET + 1, `${stats.searched} decisions reached the backend`)
})

test('the loop ends in a handful of requests, not at maxSteps', async () => {
  const { generator, stats } = alwaysSearching()
  const { steps } = await runTurn(generator)
  // Two allowed searches, then the third request is closed out: ~3 requests
  // rather than the 30 maxSteps would have permitted.
  assert.ok(steps.length <= DEFAULT_SEARCH_CALL_BUDGET + 3, `took ${steps.length} requests, ${stats.generations} generations`)
})

test('only the budgeted searches actually execute', async () => {
  const { generator } = alwaysSearching()
  const { steps } = await runTurn(generator)
  const toolSteps = steps.filter(step => step.decision.type === 'tool')
  assert.equal(toolSteps.length, DEFAULT_SEARCH_CALL_BUDGET, 'the third search must be refused, not run')
})

test('the closeout text names the reason and forbids another search', () => {
  assert.match(SEARCH_BUDGET_REMINDER, /Search is unavailable/)
  assert.match(SEARCH_BUDGET_REMINDER, /Do not ask to search again/)
})

test('the budget leaves a search-and-refine task working', async () => {
  // Search once with the user's words, then answer: the normal shape of a real
  // task must be untouched by the cap.
  let calls = 0
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      calls++
      if (calls === 1) {
        return {
          text: '<tool_call>{"name":"web_search","arguments":{"query":"RWKV 7 architecture"}}</tool_call>',
          finish: 'stop',
          stop: '</tool_call>',
        }
      }
      return { text: ' RWKV-7 uses a DPLR recurrence.', finish: 'stop' }
    },
  }
  const step = await decideStep({
    history: [{ kind: 'user', text: 'RWKV-7 用什么 recurrence？' }],
    tools: [webSearch],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })
  assert.equal(step.decision.type, 'tool')
  assert.ok(step.decision.type === 'tool')
  assert.equal(step.decision.tool.dshName, 'web_search')
})

test('a non-search tool is never capped', async () => {
  // Nine searches have already run; reading a file must still work, because the
  // cap is about retrieval, not about tool use in general.
  const history: HistoryItem[] = [{ kind: 'user', text: '读一下文件' }]
  for (let index = 0; index < 9; index++) {
    history.push({ kind: 'call', id: `s${index}`, name: 'web_search', args: { query: `q${index}` } })
    history.push({ kind: 'result', id: `s${index}`, name: 'web_search', ok: true, text: 'results' })
  }
  const readTool: WireTool = { ...webSearch, name: 'read_file', dshName: 'read', arguments: '{"file_path":"path"}' }
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      return { text: '<tool_call>{"name":"read_file","arguments":{"file_path":"a.txt"}}</tool_call>', finish: 'stop', stop: '</tool_call>' }
    },
  }
  const step = await decideStep({
    history,
    tools: [webSearch, readTool],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })
  assert.equal(step.decision.type, 'tool')
  assert.ok(step.decision.type === 'tool')
  assert.equal(step.decision.tool.dshName, 'read')
})
