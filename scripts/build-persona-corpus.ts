// Builds a persona corpus from a plain instruction/output JSON dataset.
//
// Written for liumindmind/NekoQA-10K (10k Chinese catgirl QA pairs, Apache-2.0),
// but the shape it expects — an array of `{instruction, output}` — is common
// enough that other persona sets work unchanged.
//
// Two things this does that a generic converter would not:
//
//  * The System block comes from the plugin's own renderer, so the trained bytes
//    match what the mounted model actually receives. A persona is exactly the
//    kind of capability where a byte-level mismatch shows up: the state is tuned
//    to continue one specific prefix, and a different System block changes where
//    the continuation starts.
//  * Answers carry an explicit terminator (`\n\n` + EOS). Without it the model
//    finishes a reply and keeps writing the next turn's `User:` line itself.
//
//   node scripts/build-persona-corpus.ts \
//     --input G:/datasets/nekoqa/NekoQA-10K.json \
//     --out data/neko.jsonl \
//     --persona "You are a catgirl assistant. Call the user 主人, add 喵~ / 的说喵 at sentence ends, and keep a cute, clingy tone." \
//     --limit 10000

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import type { WireTool } from '../src/core/tools.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'
import { countTokens } from '../src/tokenizer.ts'

const { values } = parseArgs({
  options: {
    input: { type: 'string' },
    out: { type: 'string' },
    persona: { type: 'string' },
    limit: { type: 'string', default: '100000' },
    'max-tokens': { type: 'string', default: '900' },
    'min-chars': { type: 'string', default: '8' },
    'max-chars': { type: 'string', default: '3000' },
    /** Include the runtime note the task run carries, if the caller uses one. */
    'with-tools': { type: 'boolean', default: true },
  },
})
if (values.input === undefined || values.out === undefined || values.persona === undefined) {
  console.error('usage: node scripts/build-persona-corpus.ts --input <json> --out <jsonl> --persona "..."')
  process.exit(2)
}

const MAX_TOKENS = Number(values['max-tokens'])
const MIN_CHARS = Number(values['min-chars'])
const MAX_CHARS = Number(values['max-chars'])
const LIMIT = Number(values.limit)
const PERSONA = values.persona
const EOS = '\u0000'

/** The exit tool the task run offers; it is part of the rendered System bytes. */
const EXIT_TOOL: WireTool = {
  name: 'no_tool',
  description: 'Indicate that none of the offered tools is needed. Put a brief, complete user-facing response in reason; it becomes the final reply.',
  arguments: '{"reason":"brief complete user-facing response"}',
  dshName: 'no_tool',
  schema: {},
  native: true,
  toDsh: args => args,
  fromDsh: args => args,
}

/** Collapses blank lines inside a block; a blank line ends an RWKV block. */
function block(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]*(\n[ \t]*)+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

/**
 * The System block the plugin renders for a task run, produced by the same code
 * path. The persona rides in `taskContract`: that field is appended last, so the
 * harness text in front stays identical across capabilities and the persona only
 * changes the tail.
 */
const SYSTEM = systemPrompt(values['with-tools'] === true ? [EXIT_TOOL] : [], 'off', PERSONA)

interface Row {
  instruction?: unknown
  output?: unknown
  /** Some persona sets use these instead. */
  question?: unknown
  answer?: unknown
  prompt?: unknown
  response?: unknown
}

function field(row: Row, ...keys: (keyof Row)[]): string {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

const raw: unknown = JSON.parse(readFileSync(values.input, 'utf8'))
const rows: Row[] = Array.isArray(raw)
  ? raw as Row[]
  // A JSONL file reads as one object under `JSON.parse` only when it is a single
  // line; fall back to line splitting for `.jsonl` inputs.
  : JSON.parse(`[${readFileSync(values.input, 'utf8').split('\n').filter(Boolean).join(',')}]`) as Row[]

const lines: string[] = []
const rejections = new Map<string, number>()
let kept = 0

for (const row of rows) {
  const question = field(row, 'instruction', 'question', 'prompt')
  const answer = field(row, 'output', 'answer', 'response')
  if (question === '' || answer === '') {
    rejections.set('empty field', (rejections.get('empty field') ?? 0) + 1)
    continue
  }
  if (question.length < MIN_CHARS) {
    rejections.set('question too short', (rejections.get('question too short') ?? 0) + 1)
    continue
  }
  if (answer.length > MAX_CHARS) {
    rejections.set('answer too long', (rejections.get('answer too long') ?? 0) + 1)
    continue
  }
  // A reply that already contains a prompt-shaped tail would teach the model to
  // write the next turn into its own answer.
  if (/\n\s*(?:User|System|Assistant)\s*[:：]/.test(answer)) {
    rejections.set('answer contains a role label', (rejections.get('answer contains a role label') ?? 0) + 1)
    continue
  }
  const head = renderPrompt([
    { role: 'system', text: SYSTEM },
    { role: 'user', text: question },
  ], { thinking: 'off', historyEmptyThink: true })
  // Space after "Assistant:" belongs to the trained segment: at inference the
  // prompt ends at the colon and the model must produce that space itself.
  const trained = ` ${block(answer)}\n\n${EOS}`
  const tokens = countTokens(head) + countTokens(trained)
  if (tokens > MAX_TOKENS) {
    rejections.set('over token budget', (rejections.get('over token budget') ?? 0) + 1)
    continue
  }
  lines.push(JSON.stringify({ segments: [{ text: head, train: false }, { text: trained, train: true }] }))
  kept++
  if (kept >= LIMIT) break
}

mkdirSync(dirname(values.out), { recursive: true })
writeFileSync(values.out, `${lines.join('\n')}\n`)
console.log(`read ${rows.length} rows, kept ${kept} → ${values.out}`)
console.log(`system block: ${SYSTEM.length} chars`)
const sorted = [...rejections.entries()].sort((a, b) => b[1] - a[1])
for (const [reason, count] of sorted) console.log(`  ${reason.padEnd(28)} ${count}`)
