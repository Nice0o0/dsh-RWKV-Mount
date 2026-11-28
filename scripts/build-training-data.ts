// Builds a capability-tuning corpus whose System block is byte-identical to what
// the plugin sends at inference.
//
// Three facts drive every line, each measured on RWKV-7 2.9B:
//
//  1. A state is bound to the exact System bytes it saw while tuning. A
//     capability trained on a hand-written stand-in answers correctly on that
//     stand-in and collapses to attribute soup (`<svg fill="50" cy="50"...`)
//     once the real prompt arrives with the agent instructions and tool catalog.
//     So the System block here is produced by the same renderer the plugin uses.
//
//  2. Without an answer terminator the model finishes the answer and keeps
//     going, writing the next turn's "User: ..." itself. U+0000 encodes as
//     token id 0 (EOS) and is what the server stops on.
//
//  3. The space after "Assistant:" belongs to the trained segment: at inference
//     the prompt ends at the colon and the model must produce that space itself.
//
// Usage:
//   node scripts/build-training-data.ts --capability svg --out data/svg.jsonl
//   node scripts/build-training-data.ts --capability tables --out data/tables.jsonl

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import type { WireTool } from '../src/core/tools.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'

const { values } = parseArgs({
  options: {
    capability: { type: 'string', default: 'svg' },
    out: { type: 'string' },
    count: { type: 'string', default: '200' },
    /** Emit {"text": ...} lines instead of masked segments (trains the whole line). */
    plain: { type: 'boolean', default: false },
    /** Match `thinking: 'full'`: end the prompt with "Assistant: <think". */
    think: { type: 'boolean', default: false },
  },
})

const capability = values.capability ?? 'svg'
const outPath = values.out ?? `data/${capability}.jsonl`
const count = Number(values.count)

/** Collapses blank lines inside a block; RWKV reads a blank line as end-of-block. */
function block(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]*(\n[ \t]*)+/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
}

const EOS = '\u0000'

/** The exit tool the task run always offers; it is part of the rendered System bytes. */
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

/**
 * The System block the plugin renders for a task run, produced by the same code
 * path so the bytes cannot drift. The capability instructions ride in
 * `taskContract`: that field is appended last, so the harness text in front of it
 * stays identical across abilities and the capability only changes the tail.
 */
function harnessSystem(capabilityInstructions: string): string {
  return systemPrompt([EXIT_TOOL], values.think ? 'full' : 'off', capabilityInstructions)
}

interface Sample {
  readonly user: string
  /** The assistant answer, without the leading space (added at render time). */
  readonly assistant: string
}

interface CapabilityCorpus {
  /** Goes into the System block's task contract. */
  readonly contract: string
  readonly samples: readonly Sample[]
}

const SVG_CONTRACT = 'You write SVG markup. Reply with one complete <svg> element and nothing else: no prose, no Markdown fence, no explanation.'

const SVG_SUBJECTS = [
  'a red circle', 'a blue square', 'a green triangle', 'a yellow star', 'a purple hexagon',
  'a mountain range', 'a simple house', 'a cat face', 'a smiling sun', 'a crescent moon',
  'a coffee cup', 'a checkmark', 'a warning sign', 'a bar chart with three bars', 'a pie chart',
  'a five-pointed star with a thick outline', 'a rounded rectangle', 'a diagonal arrow',
  'a tree with a trunk', 'a rain cloud', 'a snowflake with six arms', 'a speech bubble',
  'a heart', 'a gear with eight teeth', 'a lightbulb', 'a paper plane', 'a shield outline',
  'a location pin', 'a music note', 'a clock face', 'a battery icon', 'a wifi signal arc',
  'a magnifying glass', 'a download arrow', 'a lock', 'a key', 'a calendar grid',
  'a folder', 'a document with folded corner', 'a plus sign inside a circle',
  'a grid of nine dots', 'a wave pattern', 'a spiral', 'a bullseye target', 'a stopwatch',
  'a thermometer', 'a droplet', 'a leaf', 'a feather', 'a paw print',
]

function svgShapeFor(index: number): string {
  const hue = (index * 37) % 360
  const light = index % 2 === 0 ? 55 : 40
  const palette = `hsl(${hue} 70% ${light}%)`
  const variants: readonly string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="38" fill="${palette}"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="18" y="18" width="64" height="64" rx="8" fill="${palette}"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,12 88,82 12,82" fill="${palette}"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="none" stroke="${palette}" stroke-width="6"><circle cx="50" cy="50" r="34"/><line x1="50" y1="16" x2="50" y2="84"/></g></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M20 70 L50 25 L80 70 Z" fill="${palette}"/><circle cx="50" cy="62" r="8" fill="white"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="60" width="20" height="30" fill="${palette}"/><rect x="40" y="40" width="20" height="50" fill="${palette}"/><rect x="70" y="25" width="20" height="65" fill="${palette}"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><ellipse cx="50" cy="55" rx="36" ry="24" fill="${palette}"/><circle cx="38" cy="50" r="5" fill="white"/><circle cx="62" cy="50" r="5" fill="white"/></svg>`,
  ]
  return variants[index % variants.length]!
}

const TABLE_CONTRACT = 'You answer data questions with a Markdown table followed by exactly one conclusion sentence. No preamble, no code fence.'

const TABLE_TOPICS = [
  { subject: 'monthly revenue', rows: ['Jan,128000', 'Feb,141500', 'Mar,133200'], unit: 'CNY' },
  { subject: 'weekly signups', rows: ['Mon,42', 'Tue,51', 'Wed,38', 'Thu,64'], unit: 'users' },
  { subject: 'regional orders', rows: ['North,1840', 'South,2105', 'East,1520', 'West,990'], unit: 'orders' },
  { subject: 'error counts by service', rows: ['auth,12', 'billing,3', 'search,27'], unit: 'errors' },
  { subject: 'quarterly margin', rows: ['Q1,31.2', 'Q2,33.8', 'Q3,30.4', 'Q4,35.1'], unit: '%' },
  { subject: 'latency by endpoint', rows: ['/chat,182', '/embed,44', '/upload,310'], unit: 'ms' },
  { subject: 'inventory levels', rows: ['widget,420', 'gadget,88', 'doohickey,1502'], unit: 'units' },
  { subject: 'churn by plan', rows: ['free,4.8', 'pro,2.1', 'team,1.3'], unit: '%' },
  { subject: 'storage used per team', rows: ['design,410', 'eng,1902', 'ops,240'], unit: 'GB' },
  { subject: 'support tickets by priority', rows: ['P0,3', 'P1,17', 'P2,204'], unit: 'tickets' },
]

function tableAnswer(topic: { subject: string; rows: readonly string[]; unit: string }): string {
  const parsed = topic.rows.map(row => {
    const [name, value] = row.split(',')
    return { name: name!.trim(), value: Number(value) }
  })
  const total = parsed.reduce((sum, row) => sum + row.value, 0)
  const top = parsed.reduce((best, row) => (row.value > best.value ? row : best), parsed[0]!)
  const body = parsed.map(row => `${row.name} | ${row.value.toLocaleString('en-US')}`).join('\n')
  return `| Metric | Value |\n| --- | ---: |\n${body}\n| Total | ${total.toLocaleString('en-US')} |\n\n${top.name} leads with ${top.value.toLocaleString('en-US')} ${topic.unit}.`
}

function svgCorpus(): CapabilityCorpus {
  const samples = SVG_SUBJECTS.map((subject, index) => ({
    user: `Draw ${subject}.`,
    assistant: svgShapeFor(index),
  }))
  const chinese = ['画一个红色圆形', '画一个蓝色方块', '画一个绿色三角形', '画一条折线', '画一个笑脸']
  for (const [index, user] of chinese.entries()) {
    samples.push({ user, assistant: svgShapeFor(index + 3) })
  }
  return { contract: SVG_CONTRACT, samples }
}

function tableCorpus(): CapabilityCorpus {
  const samples = TABLE_TOPICS.map(topic => ({
    user: `Summarise ${topic.subject} as a table with a conclusion.`,
    assistant: tableAnswer(topic),
  }))
  for (const topic of TABLE_TOPICS.slice(0, 4)) {
    samples.push({ user: `把这些数据整理成表格：${topic.rows.join('，')}`, assistant: tableAnswer(topic) })
  }
  return { contract: TABLE_CONTRACT, samples }
}

const corpora: Record<string, () => CapabilityCorpus> = { svg: svgCorpus, tables: tableCorpus }
const corpus = corpora[capability]
if (corpus === undefined) {
  console.error(`unknown capability "${capability}"; available: ${Object.keys(corpora).join(', ')}`)
  process.exit(2)
}

const { contract, samples } = corpus()
const systemBlock = harnessSystem(contract)
const lines: string[] = []
for (let index = 0; index < count; index++) {
  const sample = samples[index % samples.length]!
  // Render through the real renderer: same layout, same block collapsing, same
  // generation point as the task run.
  const head = renderPrompt([
    { role: 'system', text: systemBlock },
    { role: 'user', text: sample.user },
  ], { thinking: values.think ? 'full' : 'off', historyEmptyThink: true })
  const answer = ` ${block(sample.assistant)}\n\n${EOS}`
  if (values.plain) {
    lines.push(JSON.stringify({ text: `${head}${answer}` }))
  } else {
    lines.push(JSON.stringify({ segments: [{ text: head, train: false }, { text: answer, train: true }] }))
  }
}

mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, `${lines.join('\n')}\n`)
console.log(`wrote ${lines.length} lines to ${outPath}`)
console.log(`capability: ${capability}, ${samples.length} distinct samples repeated`)
console.log(`system block: ${systemBlock.length} chars`)
