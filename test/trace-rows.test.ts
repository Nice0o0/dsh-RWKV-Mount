// Trace-tab row grouping, checked against a real (buggy) session file.
//
// session-1a2cf4c4 rendered as thirteen "作答（空输出）" rows for what were five
// exchanges. The file is intact; the grouping was reading the wrong records.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rowsOf } from '../src/client/trace-rows.ts'
import type { TraceRecord } from '../src/trace-stats.ts'

/** One exchange as the adapter writes it: decision carries the text, step closes. */
function exchange(opts: {
  purpose?: string
  output?: string
  decision?: string
  tokens?: number
  diagnostics?: string[]
}): TraceRecord[] {
  const out: TraceRecord[] = []
  for (const d of opts.diagnostics ?? []) {
    out.push({ stage: 'step', decision: d, ...d === 'no-catalog' ? { mount: 'configured default' } : {}, ...opts.purpose === undefined ? {} : { purpose: opts.purpose } })
  }
  if (opts.output !== undefined) {
    out.push({ stage: 'decision', output: opts.output, finish: 'stop', action: 'final', outcome: 'final', ...opts.purpose === undefined ? {} : { purpose: opts.purpose } })
  }
  out.push({
    stage: 'step',
    decision: opts.decision ?? 'final model',
    ...opts.purpose === undefined ? {} : { purpose: opts.purpose },
    totalTokens: opts.tokens ?? 100,
  })
  return out
}

test('an answer row carries the text of its generation', () => {
  const rows = rowsOf(exchange({ output: '我是 DeepSeek，一个 AI 助手。', diagnostics: ['no-catalog'] }))
  const answer = rows.filter(r => r.kind === 'answer')
  assert.equal(answer.length, 1, 'one exchange is one answer row')
  assert.equal(answer[0]!.record.output, '我是 DeepSeek，一个 AI 助手。')
})

test('diagnostic steps do not become extra rows when a closing step follows', () => {
  // The exact shape of session-1a2cf4c4 turn 1: no-catalog, then the real step.
  const rows = rowsOf(exchange({ output: '你好', diagnostics: ['no-catalog'] }))
  assert.equal(rows.length, 1, `expected 1 row, got ${rows.length}: ${rows.map(r => r.kind).join(',')}`)
  assert.equal(rows[0]!.kind, 'answer')
})

test('an internal request stays one row and keeps its text', () => {
  const rows = rowsOf(exchange({
    purpose: 'session-title',
    output: '问候',
    decision: 'final exit',
    diagnostics: ['internal-request'],
  }))
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.kind, 'internal')
  assert.equal(rows[0]!.record.output, '问候')
})

test('a diagnostic with no closing step is still shown', () => {
  // A request that dies in the catalog lookup must not vanish from the tab. The
  // catalog-error record is the only thing written for that turn.
  const rows = rowsOf([{ stage: 'step', decision: 'catalog-error', error: 'bad json at cards[0]' }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.kind, 'answer')
  assert.equal(rows[0]!.record.error, 'bad json at cards[0]')
})

test('interleaved title and user turns stay two rows, in write order', () => {
  // Session-1a2cf4c4 turn 1: the user's request and the session-title request
  // ran at once, so their records interleave. The diagnostics mark each branch
  // and must not appear as rows of their own.
  const records: TraceRecord[] = [
    { stage: 'step', decision: 'no-catalog', mount: 'configured default' },
    { stage: 'step', decision: 'internal-request', purpose: 'session-title' },
    { stage: 'decision', output: '你好！有什么可以帮你的？', finish: 'stop' },
    { stage: 'step', decision: 'final model', totalTokens: 1197 },
    { stage: 'decision', output: '问候', purpose: 'session-title', finish: 'stop' },
    { stage: 'step', decision: 'final exit', purpose: 'session-title', totalTokens: 789 },
  ]
  const rows = rowsOf(records)
  assert.equal(rows.length, 2)
  assert.equal(rows[0]!.kind, 'answer')
  assert.equal(rows[0]!.record.output, '你好！有什么可以帮你的？')
  assert.equal(rows[1]!.kind, 'internal')
  assert.equal(rows[1]!.record.output, '问候')
})

test('five exchanges produce five request numbers, not thirteen', () => {
  const records: TraceRecord[] = [
    ...exchange({ purpose: 'session-title', output: '问候', decision: 'final exit', diagnostics: ['internal-request'] }),
    ...exchange({ output: '你好！有什么可以帮你的？', diagnostics: ['no-catalog'] }),
    ...exchange({ output: '我是 DeepSeek。', diagnostics: ['no-catalog'] }),
    ...exchange({ output: '是的，我可以调用工具。', decision: 'tool glob', diagnostics: ['no-catalog'] }),
    ...exchange({ output: '目录下有这些文件。', diagnostics: ['no-catalog'] }),
    ...exchange({ output: '不客气。', diagnostics: ['no-catalog'] }),
  ]
  const rows = rowsOf(records)
  const closing = rows.filter(r => r.kind === 'answer' || r.kind === 'internal')
  assert.equal(closing.length, 6)
  // Request ordinals are contiguous: 0..5, no gaps from skipped diagnostics.
  assert.deepEqual(closing.map(r => r.request), [0, 1, 2, 3, 4, 5])
})

test('mount and route rows share the request of the step they precede', () => {
  const records: TraceRecord[] = [
    { stage: 'route', output: '<tool_call>{"name":"mount_capability","arguments":{"id":"svg-graphics"}}</tool_call>', outcome: 'run' },
    { stage: 'mount', mount: { cardId: 'svg-graphics', trigger: 'first', via: 'model' } },
    { stage: 'decision', output: '<svg/>', finish: 'stop', action: 'final' },
    { stage: 'step', decision: 'final model', totalTokens: 42 },
  ]
  const rows = rowsOf(records)
  assert.deepEqual(rows.map(r => r.kind), ['route', 'mount', 'answer'])
  assert.ok(rows.every(r => r.request === 0), 'all three belong to request 0')
  // Only the closing step carries the token weight.
  assert.equal(rows[2]!.tokens, 42)
  assert.equal(rows[0]!.tokens, 0)
})

test('the closing row carries the prompt bytes the model received', () => {
  // The inspector shows `record.prompt` under "实际提示词（模型收到的字节）".
  // That field lives on the decision record, so the closing step must adopt it.
  const records: TraceRecord[] = [
    { stage: 'step', decision: 'no-catalog' },
    {
      stage: 'decision',
      prompt: 'System: You are an AI agent…\n\nUser: 你好\n\nAssistant:',
      output: ' 你好！',
      finish: 'stop',
      action: 'final',
      outcome: 'final',
    },
    { stage: 'step', decision: 'final model', totalTokens: 500 },
  ]
  const rows = rowsOf(records)
  assert.equal(rows.length, 1)
  const rec = rows[0]!.record
  assert.match(rec.prompt ?? '', /System: You are an AI agent/)
  assert.equal(rec.output, ' 你好！')
  assert.equal(rec.finish, 'stop')
})

test('a row with no generation still renders, prompt absent', () => {
  // catalog-error never generates, so there are no bytes to show.
  const rows = rowsOf([{ stage: 'step', decision: 'catalog-error', error: 'cards[0]: mount must be an object' }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.record.prompt, undefined)
})

test('route rows keep the routing prompt they were given', () => {
  const records: TraceRecord[] = [
    { stage: 'route', prompt: 'System: You choose which capability…', output: '<tool_call>…', outcome: 'run' },
    { stage: 'mount', mount: { cardId: 'svg-graphics' } },
    { stage: 'decision', prompt: 'System: You are an AI agent…', output: '<svg/>', finish: 'stop' },
    { stage: 'step', decision: 'final model', totalTokens: 10 },
  ]
  const rows = rowsOf(records)
  assert.equal(rows[0]!.kind, 'route')
  assert.match(rows[0]!.record.prompt ?? '', /choose which capability/)
  assert.equal(rows[2]!.kind, 'answer')
  assert.match(rows[2]!.record.prompt ?? '', /You are an AI agent/)
})
