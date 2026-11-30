// The retrieval budget: a per-turn cap on web_search / web_fetch.
//
// Why this exists at all: the duplicate gate keys on the exact arguments, which
// is right for read/edit (same call = same file) and useless for search, because
// RWKV rewords the query every retry. All four queries below are verbatim from
// session-120e28ea, a live loop where the turn never ended.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateToolCall } from '../src/core/step-gates.ts'
import { analyzeTurn, SEARCH_BUDGET_REMINDER, type HistoryItem } from '../src/core/policy.ts'
import { DEFAULT_SEARCH_CALL_BUDGET, SEARCH_TOOLS } from '../src/core/defaults.ts'
import type { Action } from '../src/core/parse.ts'
import type { WireTool } from '../src/core/tools.ts'

/** The four searches the loop actually made, in order. */
const QUERIES = [
  ['猫咪服装 可爱 穿着', '猫咪 学习 动作 教程', '猫咪 尾巴 表达情绪'],
  ['猫诗 诗歌 猫咪 诗词', '猫咪 诗歌 写作 范例'],
  ['猫诗 写一首关于猫的诗'],
  ['猫诗 关于猫的诗 猫的诗 关于猫的诗句'],
] as const

// Matches the real `tool-mappings.ts` entry: the declared key is `queries`, and
// the alias table rewrites a model-written `query` into it.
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

const readTool: WireTool = {
  name: 'read_file',
  description: 'Read a file.',
  arguments: '{"file_path":"path"}',
  dshName: 'read',
  schema: { properties: { file_path: { type: 'string' } } },
  native: true,
  toDsh: args => args,
  fromDsh: args => args,
}

const gateOptions = {
  outputRepairs: true,
  guards: true,
  maxConsecutiveFailures: 2,
  duplicateGateMode: 'bounded' as const,
  searchCallBudget: DEFAULT_SEARCH_CALL_BUDGET,
}

function call(name: string, args: Record<string, unknown>): Extract<Action, { type: 'tool' }> {
  return { type: 'tool', name, args, repairs: [] }
}

/** History with one executed search per query, as DSH would report it. */
function historyAfter(searches: number): HistoryItem[] {
  const items: HistoryItem[] = [{ kind: 'user', text: '你可以调用工具吗' }]
  for (let index = 0; index < searches; index++) {
    const args = { query: QUERIES[Math.min(index, QUERIES.length - 1)]![0] }
    items.push({ kind: 'call', id: `c${index}`, name: 'web_search', args })
    items.push({ kind: 'result', id: `c${index}`, name: 'web_search', ok: true, text: 'some results' })
  }
  return items
}

test('the search tools are the ones we hope they are', () => {
  assert.deepEqual([...SEARCH_TOOLS].sort(), ['web_fetch', 'web_search'])
  assert.equal(DEFAULT_SEARCH_CALL_BUDGET, 2)
})

test('analyzeTurn counts searches separately from steps', () => {
  const state = analyzeTurn(historyAfter(3))
  assert.equal(state.searchCalls, 3)
  // steps counts the same calls, but searchCalls is what the budget reads: a
  // turn may run many non-search tools and still be well inside its budget.
  assert.equal(state.steps, 3)
})

test('a reworded search does not look like a repeat to the exact-match gate', () => {
  // This is the defect that let the loop run: four searches, four call keys.
  const keys = QUERIES.map(([first]) => JSON.stringify({ query: first }))
  assert.equal(new Set(keys).size, keys.length)
})

test('search is closed out once the budget is spent', () => {
  const state = analyzeTurn(historyAfter(DEFAULT_SEARCH_CALL_BUDGET))
  const gate = gateToolCall(
    call('web_search', { query: '猫诗 全新的说法' }),
    state,
    [webSearch],
    gateOptions,
    false,
  )
  assert.equal(gate.type, 'closeout')
  assert.equal(gate.type === 'closeout' && gate.reminder, SEARCH_BUDGET_REMINDER)
})

test('a reworded third search is closed out even though its key is new', () => {
  // Three searches already ran, all with distinct wordings, so epochKeyCounts
  // holds no entry for this one and the exact-match gate would have run it.
  const state = analyzeTurn(historyAfter(3))
  assert.equal(state.epochKeyCounts.size, 3)
  const gate = gateToolCall(call('web_search', { query: '又一个新搜索词' }), state, [webSearch], gateOptions, false)
  assert.equal(gate.type, 'closeout')
})

test('the budget allows the searches up to its limit', () => {
  for (let used = 0; used < DEFAULT_SEARCH_CALL_BUDGET; used++) {
    const gate = gateToolCall(call('web_search', { query: `q${used}` }), analyzeTurn(historyAfter(used)), [webSearch], gateOptions, false)
    assert.equal(gate.type, 'run', `search ${used + 1} of ${DEFAULT_SEARCH_CALL_BUDGET} must be allowed`)
  }
})

test('the budget never blocks a non-search tool', () => {
  const state = analyzeTurn(historyAfter(9))
  const gate = gateToolCall(call('read_file', { file_path: 'a.txt' }), state, [readTool], gateOptions, false)
  assert.equal(gate.type, 'run')
})

test('web_fetch shares the budget with web_search', () => {
  const state = analyzeTurn(historyAfter(DEFAULT_SEARCH_CALL_BUDGET))
  const fetchTool: WireTool = { ...webSearch, name: 'web_fetch', dshName: 'web_fetch' }
  const gate = gateToolCall(call('web_fetch', { url: 'https://example.com' }), state, [fetchTool], gateOptions, false)
  assert.equal(gate.type, 'closeout')
})

test('a budget of zero disables the cap', () => {
  const state = analyzeTurn(historyAfter(9))
  const gate = gateToolCall(call('web_search', { query: 'still going' }), state, [webSearch], { ...gateOptions, searchCallBudget: 0 }, false)
  assert.equal(gate.type, 'run')
})

test('guards off bypasses the budget too', () => {
  const state = analyzeTurn(historyAfter(9))
  const gate = gateToolCall(call('web_search', { query: 'still going' }), state, [webSearch], { ...gateOptions, guards: false }, false)
  assert.equal(gate.type, 'run')
})
