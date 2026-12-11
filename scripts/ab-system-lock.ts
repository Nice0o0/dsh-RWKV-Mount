// Controlled A/B for the state vs adapter question, with the System block held at
// the exact bytes the capability was trained on.
//
// The first attempt produced all-zero cells for three reasons that had nothing to
// do with the mount:
//   * thinking:off, yet 2.9B keeps opening `<think>` on its own and burns the
//     budget there, so a small max_tokens measured thinking, not the mount;
//   * the scorer read raw bytes instead of the cleaned answer the plugin hands to
//     DSH, so a stripped think block counted as failure;
//   * the "locked" System was not the one the corpus actually used.
//
// This version fixes all three: the System comes from the same renderer the
// training corpus used, the budget is large enough to finish thinking, and the
// score is computed on `cleanFinalText` — the same reduction the plugin applies.
//
//   node scripts/ab-system-lock.ts <baseURL> <model> \
//     --state ID --adapter ID [--runs 3] [--budget 3000] [--verbose]

import { parseArgs } from 'node:util'
import type { WireTool } from '../src/core/tools.ts'
import { buildCatalog } from '../src/core/tools.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'
import { cleanFinalText } from '../src/core/parse.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    state: { type: 'string' },
    adapter: { type: 'string' },
    runs: { type: 'string', default: '3' },
    budget: { type: 'string', default: '3000' },
    contract: { type: 'string' },
    verbose: { type: 'boolean', default: false },
  },
})
const [baseURL, model] = positionals
if (!baseURL || !model || values.state === undefined || values.adapter === undefined) {
  console.error('usage: node scripts/ab-system-lock.ts <baseURL> <model> --state ID --adapter ID [--runs 3] [--budget 3000]')
  process.exit(2)
}

const CONTRACT = values.contract
  ?? 'You write SVG markup. Reply with one complete <svg> element and nothing else: no prose, no Markdown fence, no explanation.'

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

/** A one-tool catalog: the minimum the training corpus was rendered against. */
const LOCKED_SYSTEM = systemPrompt([EXIT_TOOL], 'off', CONTRACT)

/** A drifted prefix: one extra tool entry, nothing else changes. */
const DRIFT_TOOL: WireTool = {
  name: 'read',
  description: 'Read a UTF-8 text file and return line-numbered content.',
  arguments: '{"file_path":"Path to read"}',
  dshName: 'read',
  schema: {},
  native: true,
  toDsh: args => args,
  fromDsh: args => args,
}
const DRIFT_SYSTEM = systemPrompt([DRIFT_TOOL, EXIT_TOOL], 'off', CONTRACT)

/** The catalog DSH actually mounts for a coding session. */
const DSH_OFFERED = [
  { name: 'read', description: 'Read a UTF-8 text file and return line-numbered content.', parameters: { type: 'object', properties: { file_path: { type: 'string' } }, required: ['file_path'] } },
  { name: 'write', description: 'Create or fully replace a UTF-8 text file.', parameters: { type: 'object', properties: { file_path: { type: 'string' }, content: { type: 'string' } }, required: ['file_path', 'content'] } },
  { name: 'edit', description: 'Edit an existing UTF-8 text file by replacing literal text.', parameters: { type: 'object', properties: { file_path: { type: 'string' }, old_string: { type: 'string' }, new_string: { type: 'string' } }, required: ['file_path', 'old_string', 'new_string'] } },
  { name: 'glob', description: 'Find files whose paths match a glob pattern.', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } }, required: ['pattern'] } },
  { name: 'grep', description: 'Search file contents with a ripgrep regular expression.', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } }, required: ['pattern'] } },
] as never[]
const REAL_SYSTEM = systemPrompt(buildCatalog(DSH_OFFERED, { mode: 'mapped', names: 'dsh', exclude: [] }), 'off', CONTRACT)

const PROMPTS = [
  'Draw a purple hexagon.',
  'Draw a blue triangle.',
  'Draw a green circle.',
  'Draw a yellow star.',
  'Draw a red square.',
  'Draw a simple house.',
  '画一个红色圆形',
  'Draw a smiling sun.',
]

interface Verdict {
  readonly ok: boolean
  readonly reason: string
}

/**
 * Scores the answer the plugin would hand to DSH, not the raw completion.
 */
function judge(text: string, truncated: boolean): Verdict {
  const cleaned = cleanFinalText(text)
  if (cleaned === '') {
    if (text.includes('<think') && !text.includes('</think>')) return { ok: false, reason: 'think never closed' }
    return { ok: false, reason: 'empty answer' }
  }
  if (truncated && !cleaned.includes('</svg>')) return { ok: false, reason: 'budget hit mid-answer' }
  if (/\n\s*(?:User|System|Assistant)\s*:/.test(cleaned)) return { ok: false, reason: 'next turn leaked' }
  const opens = (cleaned.match(/<svg\b/g) ?? []).length
  const closes = (cleaned.match(/<\/svg>/g) ?? []).length
  if (opens === 0) return { ok: false, reason: 'no <svg>' }
  if (opens > 1) return { ok: false, reason: `${opens} svg documents` }
  if (closes !== 1) return { ok: false, reason: 'unclosed svg' }
  if (!cleaned.startsWith('<svg')) return { ok: false, reason: 'prose before svg' }
  if (!cleaned.endsWith('</svg>')) return { ok: false, reason: 'prose after svg' }
  const tags = cleaned.match(/<[a-zA-Z][^>]*>/g) ?? []
  for (const tag of tags) {
    if (((tag.match(/"/g) ?? []).length) % 2 !== 0) return { ok: false, reason: 'unbalanced quotes' }
    if (/\b[a-z-]+\s+[a-z-]+\s*=/.test(tag.replace(/"[^"]*"/g, '""'))) return { ok: false, reason: 'attribute collapse' }
  }
  return { ok: true, reason: 'ok' }
}

interface Cell {
  readonly label: string
  readonly system: string
  readonly mount: { stateId?: string; adapterId?: string }
}

const cells: Cell[] = [
  { label: 'state/locked', system: LOCKED_SYSTEM, mount: { stateId: values.state } },
  { label: 'adapter/locked', system: LOCKED_SYSTEM, mount: { adapterId: values.adapter } },
  { label: 'bare/locked', system: LOCKED_SYSTEM, mount: {} },
  { label: 'state/drift+1', system: DRIFT_SYSTEM, mount: { stateId: values.state } },
  { label: 'adapter/drift+1', system: DRIFT_SYSTEM, mount: { adapterId: values.adapter } },
  { label: 'state/real-dsh', system: REAL_SYSTEM, mount: { stateId: values.state } },
  { label: 'adapter/real-dsh', system: REAL_SYSTEM, mount: { adapterId: values.adapter } },
]

const budget = Number(values.budget)

async function generate(
  system: string,
  task: string,
  mount: { stateId?: string; adapterId?: string },
): Promise<{ text: string; truncated: boolean }> {
  const prompt = renderPrompt([
    { role: 'system', text: system },
    { role: 'user', text: task },
  ], { thinking: 'off', historyEmptyThink: true })
  const response = await fetch(`${baseURL!.replace(/\/+$/, '')}/v1/batch/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      contents: [prompt],
      max_tokens: budget,
      temperature: 0.35,
      top_k: 65536,
      top_p: 0.85,
      alpha_presence: 0.5,
      alpha_frequency: 0.2,
      alpha_decay: 0.996,
      stream: false,
      chunk_size: 1,
      stop: ['\u0000', '\n\nUser:', '\nUser:'],
      ...mount.stateId ? { state_id: mount.stateId } : {},
      ...mount.adapterId ? { adapter_id: mount.adapterId } : {},
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 160)}`)
  const body = await response.json() as { choices?: { message?: { content?: string }; finish_reason?: string }[] }
  const choice = body.choices?.[0]
  return { text: choice?.message?.content ?? '', truncated: choice?.finish_reason === 'length' }
}

const runs = Number(values.runs)
console.log(`prompts=${PROMPTS.length} runs=${runs} budget=${budget}`)
console.log(`system lengths: locked=${LOCKED_SYSTEM.length} drift+1=${DRIFT_SYSTEM.length} real-dsh=${REAL_SYSTEM.length}\n`)

const tally = new Map<string, { pass: number; total: number; reasons: Map<string, number> }>()
for (const cell of cells) tally.set(cell.label, { pass: 0, total: 0, reasons: new Map() })

for (let run = 0; run < runs; run++) {
  for (const task of PROMPTS) {
    for (const cell of cells) {
      const bucket = tally.get(cell.label)!
      bucket.total++
      let result: { text: string; truncated: boolean }
      try {
        result = await generate(cell.system, task, cell.mount)
      } catch {
        bucket.reasons.set('request error', (bucket.reasons.get('request error') ?? 0) + 1)
        continue
      }
      const verdict = judge(result.text, result.truncated)
      if (verdict.ok) bucket.pass++
      bucket.reasons.set(verdict.reason, (bucket.reasons.get(verdict.reason) ?? 0) + 1)
      if (values.verbose === true) console.log(`  [${cell.label}] ${JSON.stringify(task)} -> ${verdict.reason}`)
    }
  }
  process.stdout.write(`\rrun ${run + 1}/${runs}`)
}
console.log('')

console.log('\n| cell | system | pass | rate | failures |')
console.log('| --- | ---: | ---: | ---: | --- |')
for (const cell of cells) {
  const bucket = tally.get(cell.label)!
  const failures = [...bucket.reasons.entries()]
    .filter(([reason]) => reason !== 'ok')
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([reason, count]) => `${reason}×${count}`)
    .join(', ') || '—'
  const rate = bucket.total === 0 ? 0 : bucket.pass / bucket.total
  console.log(`| ${cell.label} | ${cell.system.length} | ${bucket.pass}/${bucket.total} | ${(rate * 100).toFixed(0)}% | ${failures} |`)
}
