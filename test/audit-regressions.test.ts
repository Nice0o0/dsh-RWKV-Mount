// Regression tests for core/backend bugs found in the repository audit.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { sseData, type GenerateRequest, type GenerateResult, type Generator } from '../src/backend/generator.ts'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { directiveMount, parseDirectives } from '../src/core/directives.ts'
import { applyRouteResult, dispatchRoute, recordKeptMessage, type SessionMountState } from '../src/core/dispatch.ts'
import { displayCleanPath } from '../src/core/fold-pairs.ts'
import { buildExcludedTools } from '../src/core/history-mode.ts'
import { mountedStep } from '../src/core/mounted-step.ts'
import { parseCardFile } from '../src/core/cards.ts'
import { currentDateLine } from '../src/core/prompt.ts'
import { handleTraceRoute } from '../src/routes.ts'
import { isHttpUrl, normalizeBaseURL } from '../src/client/url.ts'
import { rowsOf } from '../src/client/trace-rows.ts'
import { TraceLocation } from '../src/traces.ts'

test('valid directive followed by an unknown @token keeps the valid directive', () => {
  const parsed = parseDirectives('@mount:svg @src/app.ts 读一下这个文件')
  assert.deepEqual(parsed.directives, [{ kind: 'card', id: 'svg' }])
  assert.equal(parsed.text, '@src/app.ts 读一下这个文件')
})

test('@mount:<card> @state: clears the card stateId instead of keeping it', async () => {
  const cards = parseCardFile({
    version: 1,
    cards: [{ id: 'both', name: 'Both', description: 'State + adapter.', mount: { stateId: 's1', adapterId: 'a1', adapterScale: 0.8 } }],
  })
  const seenMounts: Array<GenerateRequest['mount']> = []
  const generator: Generator = {
    async generate(req): Promise<GenerateResult> {
      seenMounts.push(req.mount)
      return { text: 'done', finish: 'stop' }
    },
  }
  const directive = directiveMount(parseDirectives('@mount:both @state: hello').directives)
  const result = await mountedStep({
    history: [{ kind: 'user', text: 'hello' }],
    task: 'hello',
    tools: [],
    config: DEFAULT_HARNESS,
    generator,
    cards,
    inventory: { stateIds: ['s1'], adapterIds: ['a1'] },
    sessionState: {},
    directive,
  })
  assert.equal(result.mount.stateId, undefined)
  assert.equal(result.mount.adapterId, 'a1')
  assert.deepEqual(seenMounts, [{ adapterId: 'a1', adapterScale: 0.8 }])
})

test('bare-base routing and @unmount explicitly pass empty mount {} to override fallback defaults', async () => {
  const cards = parseCardFile({
    version: 1,
    cards: [{ id: 'svg', name: 'SVG', description: 'Draw SVG.', mount: { adapterId: 'a1' } }],
  })
  const seenMounts: Array<GenerateRequest['mount']> = []
  const generator: Generator = {
    async generate(req): Promise<GenerateResult> {
      seenMounts.push(req.mount)
      if (seenMounts.length === 1) {
        return { text: '<tool_call>{"name":"no_tool","arguments":{"reason":"plain"}}</tool_call>', finish: 'stop' }
      }
      return { text: 'plain answer', finish: 'stop' }
    },
  }
  await mountedStep({
    history: [{ kind: 'user', text: '帮我算一下 2+2' }],
    task: '帮我算一下 2+2',
    tools: [],
    config: DEFAULT_HARNESS,
    generator,
    cards,
    inventory: { stateIds: [], adapterIds: ['a1'] },
    sessionState: {},
  })
  // Both routing and declined task must explicitly pass `{}` (not undefined).
  assert.deepEqual(seenMounts, [{}, {}])
})

test('sticky decline still re-routes on topic shift and refreshEvery counts kept messages', () => {
  const declined: SessionMountState = applyRouteResult({}, { via: 'filler', routedOn: '你好' })
  assert.equal(declined.declined, true)
  assert.equal(declined.messagesSinceRoute, 0)
  // Topic shift enabled: a new topic breaks out of a sticky decline.
  const shifted = dispatchRoute({
    state: declined,
    policy: { onTopicShift: true },
    text: '用 SVG 画一只猫',
    available: ['svg'],
  })
  assert.equal(shifted.route, true)
  assert.equal(shifted.trigger, 'topic-shift')

  // refreshEvery counts kept messages and resets after a fresh route.
  let state: SessionMountState = applyRouteResult({}, { via: 'model', routedOn: '画圆', card: parseCardFile({ version: 1, cards: [{ id: 'svg', name: 'SVG', description: 'Draw', mount: { adapterId: 'a1' } }] })[0]! })
  assert.equal(dispatchRoute({ state, policy: { refreshEvery: 2 }, text: '再画一个', available: ['svg'] }).route, false)
  state = recordKeptMessage(state)
  assert.equal(dispatchRoute({ state, policy: { refreshEvery: 2 }, text: '再画一个', available: ['svg'] }).route, false)
  state = recordKeptMessage(state)
  assert.equal(dispatchRoute({ state, policy: { refreshEvery: 2 }, text: '再画一个', available: ['svg'] }).route, true)
  state = applyRouteResult(state, { via: 'model', routedOn: '再画一个', card: parseCardFile({ version: 1, cards: [{ id: 'svg', name: 'SVG', description: 'Draw', mount: { adapterId: 'a1' } }] })[0]! })
  assert.equal(dispatchRoute({ state, policy: { refreshEvery: 2 }, text: '继续', available: ['svg'] }).route, false)
})

test('currentDateLine falls back cleanly on an invalid timeZone', () => {
  const line = currentDateLine(Date.UTC(2026, 11, 11), 'Not/A_Real_Zone')
  assert.match(line, /^Current date: \d{4}-\d{2}-\d{2} \(/)
})

test('sseData ignores trailing empty data: line without crashing', async () => {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"ok":true}\n\ndata:'))
      controller.close()
    },
  })
  const items: string[] = []
  for await (const item of sseData(stream)) items.push(item)
  assert.deepEqual(items, ['{"ok":true}'])
})

test('handleTraceRoute returns 400 on malformed percent-encoding instead of throwing', async () => {
  let status = 0
  let body = ''
  const req = { url: '/api/rwkv-mount/traces/%E0%A4%A', method: 'GET' } as IncomingMessage
  const res = {
    writeHead(code: number) { status = code; return this },
    end(chunk?: string) { body = String(chunk ?? '') },
  } as unknown as ServerResponse
  const handled = await handleTraceRoute(req, res, {
    location: () => new TraceLocation(tmpdir()),
    recording: () => true,
  })
  assert.equal(handled, true)
  assert.equal(status, 400)
  assert.match(body, /malformed session id/)
})

test('TraceLocation rejects "." session id and excludes *.relay.jsonl from list()', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rwkv-trace-test-'))
  try {
    writeFileSync(join(dir, 'sess-1.jsonl'), '{"stage":"step"}\n')
    writeFileSync(join(dir, 'sess-1.relay.jsonl'), '{"at":1}\n')
    const loc = new TraceLocation(dir)
    assert.equal(loc.path('.'), undefined)
    assert.equal(loc.path('..'), undefined)
    const listed = loc.list()
    assert.deepEqual(listed.map(item => item.session), ['sess-1'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('displayCleanPath normalizes Windows absolute paths relative to cwd', () => {
  assert.equal(displayCleanPath('C:\\repo\\src\\app.ts', 'C:\\repo'), 'src/app.ts')
  assert.equal(displayCleanPath('C:\\other\\file.ts', 'C:\\repo'), 'C:/other/file.ts')
})

test('buildExcludedTools keeps edit when edit_lines is not registered', () => {
  assert.deepEqual(buildExcludedTools({ editMode: 'line-edit', availableTools: ['read', 'edit', 'write'] }), ['todo_plan', 'todo_update'])
  assert.deepEqual(buildExcludedTools({ editMode: 'line-edit', availableTools: ['read', 'edit', 'edit_lines'] }), ['edit', 'todo_plan', 'todo_update'])
})

test('isHttpUrl and normalizeBaseURL reject malformed URLs, credentials, and queries', () => {
  assert.equal(isHttpUrl(normalizeBaseURL('127.0.0.1:8010')), true)
  assert.equal(isHttpUrl(normalizeBaseURL('//evil.example')), false)
  assert.equal(isHttpUrl('http:///host'), false)
  assert.equal(isHttpUrl('http://user:pass@127.0.0.1:8010'), false)
  assert.equal(isHttpUrl('http://127.0.0.1:8010/?q=1'), false)
})

test('rowsOf preserves step repairs and isolates concurrent purpose generations', () => {
  const rows = rowsOf([
    { stage: 'decision', prompt: 'USER_PROMPT', output: 'USER_OUT', repairs: [] },
    { stage: 'decision', purpose: 'session-title', prompt: 'TITLE_PROMPT', output: 'TITLE_OUT', repairs: [] },
    { stage: 'step', decision: 'tool read', repairs: ['path_repaired'], totalTokens: 50 },
    { stage: 'step', purpose: 'session-title', decision: 'final bare', repairs: [], totalTokens: 12 },
  ])
  assert.equal(rows.length, 2)
  assert.equal(rows[0]!.record.output, 'USER_OUT')
  assert.equal(rows[0]!.record.prompt, 'USER_PROMPT')
  assert.deepEqual(rows[0]!.record.repairs, ['path_repaired'])
  assert.equal(rows[1]!.record.output, 'TITLE_OUT')
  assert.equal(rows[1]!.record.prompt, 'TITLE_PROMPT')
})

