// DSH's internal requests (session title) and the trace rendering that shows them.
//
// Two defects from session-1a2cf4c4, both visible to the user:
//
//  1. A session-title request carries a complete instruction in its own system
//     message ("Return only the title on one line, in plain text, no quotes, no
//     explanation"). Running it through `decideStep` appended the agent protocol
//     underneath — `Choose one action:` plus a tool catalog — so the model
//     answered the protocol: the title arrived as
//     `{"name":"no_tool","arguments":{"reason":"…the title could be 问候…"}}`
//     with 1590 characters of reasoning in front of it.
//
//  2. A `step` record carries only accounting; its text lives in the `decision`
//     record before it. The trace view read `output` off the step, so every
//     answer row rendered "（空输出）" while the reply sat one line away.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bareStep, DEFAULT_HARNESS } from '../src/core/agent.ts'
import type { Generator, GenerateRequest, GenerateResult } from '../src/backend/generator.ts'

/** The system message DSH puts on a session-title request, verbatim. */
const TITLE_SYSTEM = `System: Create a concise title for an AI coding-assistant session from the supplied human messages.
Return only the title on one line, **in plain text of natural language**, with no quotes, prefix, explanation, Markdown, XML, or terminal control codes. No code is allowed.
Use the language of the messages.
Aim for about 5 words in non-CJK languages or 10 CJK characters.
If the messages give little to name, still return a short best-effort title, such as Greeting, instead of explaining.`

test('an internal request is generated without the action protocol', async () => {
  let seen = ''
  const generator: Generator = {
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      seen = request.prompt
      return { text: '问候', finish: 'stop' }
    },
  }
  const result = await bareStep({
    system: TITLE_SYSTEM,
    history: [{ kind: 'user', text: 'Generate the session title from this JSON array of human messages:\n[{"seq":9,"text":"你好"}]' }],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })

  // The protocol must not appear anywhere: no catalog, no "Choose one action".
  assert.doesNotMatch(seen, /Choose one action/)
  assert.doesNotMatch(seen, /<tool_call>/)
  assert.doesNotMatch(seen, /"name":"no_tool"/)
  // DSH's own instruction is carried through untouched.
  assert.match(seen, /Return only the title on one line/)
  // The title comes back as the answer, not buried in a tool argument.
  assert.equal(result.decision.type, 'final')
  assert.equal(result.decision.type === 'final' && result.decision.text, '问候')
})

test('a model that writes prose+reasoning still yields just the title', async () => {
  // What RWKV actually did under the buggy prompt: a long think block, then a
  // no_tool call whose `reason` held the title.
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      return {
        text: '<think>The user wants a session title. The message is 你好…</think>\n问候',
        finish: 'stop',
      }
    },
  }
  const result = await bareStep({
    system: TITLE_SYSTEM,
    history: [{ kind: 'user', text: 'Generate the session title…' }],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })
  assert.equal(result.decision.type, 'final')
  // cleanFinalText strips the leading think block.
  assert.equal(result.decision.type === 'final' && result.decision.text, '问候')
})

test('bare generation still stops at a role boundary', async () => {
  // The NUL/EOD terminators are added by the backend client (lightning.ts
  // DEFAULT_TEXT_STOPS); what this layer contributes is the decoded-text stops,
  // and without them a title that keeps writing would run into a second turn.
  let stops: readonly string[] = []
  const generator: Generator = {
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      stops = request.stops
      return { text: '问候', finish: 'stop' }
    },
  }
  await bareStep({
    system: TITLE_SYSTEM,
    history: [{ kind: 'user', text: 'title please' }],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
  })
  assert.ok(stops.includes('\nUser:'), 'role-boundary stop')
  assert.ok(stops.includes('</tool_call>'), 'a model that answers with a call is cut there')
})

test('the bare step records one generation, under the answer stage', async () => {
  const traces: { stage: string; action: string }[] = []
  const generator: Generator = {
    async generate(): Promise<GenerateResult> {
      return { text: '问候', finish: 'stop' }
    },
  }
  const result = await bareStep({
    system: TITLE_SYSTEM,
    history: [{ kind: 'user', text: 'title please' }],
    config: { ...DEFAULT_HARNESS, thinking: 'off' },
    generator,
    hooks: { trace: trace => traces.push({ stage: trace.stage, action: trace.action }) },
  })
  assert.equal(result.generations, 1)
  assert.equal(traces.length, 1)
  assert.equal(traces[0]!.stage, 'answer')
  assert.equal(traces[0]!.action, 'bare')
})
