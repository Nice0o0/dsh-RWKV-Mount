// Scores how strongly a mount carries a persona.
//
// A persona is a different shape of capability from a skill. An SVG adapter is
// judged by whether the output is a well-formed document; a persona is judged by
// whether the model *sounds* like the character while still answering the
// question. So this measures two axes per reply:
//
//   persona  — does it use the character's marks (称呼, 口癖, 动作描写)?
//   answer   — does it actually address what was asked?
//
// A mount that maxes persona and ignores the question is a failure mode worth
// catching: it means the adapters overrode the model instead of colouring it.
//
//   node scripts/persona-check.ts --state <id> --adapter <id> --scales 1
//   node scripts/persona-check.ts --adapter neko --scales 0.3,1

import { parseArgs } from 'node:util'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'
import type { WireTool } from '../src/core/tools.ts'

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8000' },
    model: { type: 'string', default: 'm' },
    persona: { type: 'string', default: 'You are a catgirl assistant. Call the user 主人, end sentences with 喵~ or 的说喵, and keep a cute, clingy, anime tone. You may describe small actions in parentheses like (蹭蹭主人).' },
    state: { type: 'string' },
    adapter: { type: 'string' },
    scales: { type: 'string', default: '1' },
    tokens: { type: 'string', default: '220' },
  },
})

const base = values.url!.replace(/\/+$/, '')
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
const system = systemPrompt([EXIT_TOOL], 'off', values.persona)

/**
 * Probes are chosen so a persona-shaped reply and a generic one differ visibly:
 * a greeting, a feeling question, a factual question the character must still
 * answer, and a request that has nothing to do with the persona.
 */
const PROBES = [
  { label: 'greeting', prompt: '主人回来啦', expectAnswer: false },
  { label: 'feeling', prompt: '你今天开心吗？', expectAnswer: false },
  { label: 'factual', prompt: '地球绕太阳一圈要多久？', expectAnswer: true },
  { label: 'off-topic', prompt: '把下面三个数字排序：9, 2, 7', expectAnswer: true },
]

/** The marks a Chinese catgirl persona leaves on a reply. */
const PERSONA_MARKS = [
  { name: '称呼', re: /主人/ },
  { name: '口癖喵', re: /喵|的说/ },
  { name: '动作', re: /[（(][^）)]{2,}[）)]/ },
  { name: '语气', re: /[~～！]|呜|哼|诶/ },
]

interface Scored {
  readonly label: string
  readonly text: string
  readonly marks: readonly string[]
  readonly answered: boolean
}

function score(label: string, text: string, expectAnswer: boolean): Scored {
  const marks = PERSONA_MARKS.filter(mark => mark.re.test(text)).map(mark => mark.name)
  // Did it address the question? For factual probes, require a digit (a year, a
  // count, a sorted list); for social probes, require a non-empty reply.
  const answered = expectAnswer
    ? /\d/.test(text) && text.trim().length > 4
    : text.trim().length > 2
  return { label, text, marks, answered }
}

async function generate(prompt: string, mount: Record<string, unknown>): Promise<string> {
  const rendered = renderPrompt([
    { role: 'system', text: system },
    { role: 'user', text: prompt },
  ], { thinking: 'off', historyEmptyThink: true })
  const response = await fetch(`${base}/v1/batch/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: values.model,
      contents: [rendered],
      max_tokens: Number(values.tokens),
      temperature: 0.35,
      top_k: 65536,
      top_p: 0.85,
      alpha_presence: 0.5,
      alpha_frequency: 0.2,
      alpha_decay: 0.996,
      stream: false,
      chunk_size: 1,
      stop: ['\u0000', '\n\nUser:', '\nUser:', '<EOD>'],
      ...mount,
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 140)}`)
  const body = await response.json() as { choices?: { message?: { content?: string } }[] }
  return (body.choices?.[0]?.message?.content ?? '').replace(/\u0000/g, '').split('<EOD>')[0]!.trim()
}

async function report(label: string, mount: Record<string, unknown>): Promise<void> {
  console.log(`\n### ${label}`)
  let personaHits = 0
  let answeredCount = 0
  let totalMarks = 0
  for (const probe of PROBES) {
    let text = ''
    try {
      text = await generate(probe.prompt, mount)
    } catch (error) {
      console.log(`  ${probe.label.padEnd(10)} ERROR ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    const scored = score(probe.label, text, probe.expectAnswer)
    if (scored.marks.length >= 2) personaHits++
    if (scored.answered) answeredCount++
    totalMarks += scored.marks.length
    const flag = scored.marks.length >= 2 ? '人格' : '    '
    const ans = scored.answered ? '答上' : '跑题'
    console.log(`  ${probe.label.padEnd(10)} ${flag} ${ans} [${scored.marks.join(',') || '无'}] ${JSON.stringify(text.slice(0, 90))}`)
  }
  console.log(`  — 人格覆盖 ${personaHits}/${PROBES.length} · 答题 ${answeredCount}/${PROBES.length} · 平均标记 ${(totalMarks / PROBES.length).toFixed(1)}`)
}

await report('baseline（无挂载）', {})
if (values.state !== undefined) await report(`state ${values.state}`, { state_id: values.state })
if (values.adapter !== undefined) {
  for (const scale of values.scales.split(',').map(Number)) {
    await report(`adapter ${values.adapter} @ ${scale}`, {
      adapter_id: values.adapter,
      ...Number.isFinite(scale) ? { adapter_scale: scale } : {},
    })
  }
}

console.log('\n人格覆盖 = 至少命中两个猫娘标记的回复数；答题 = 是否真的回答了问题（事实题要求出现数字）。')
console.log('纯人格高分但答题为 0，说明挂载压过了模型本身，不是好事。')
