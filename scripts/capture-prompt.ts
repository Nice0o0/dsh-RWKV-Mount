// Captures the exact prompt bytes the plugin sends for a task, so a capability
// can be trained on the same prefix it will see at inference.
//
// A state is bound to the System bytes it was tuned against: training against a
// hand-written stand-in for the harness prompt produces a capability that
// collapses once the real request arrives with different agent instructions and
// a different tool catalog. This script runs the real renderer, so the captured
// prefix is byte-identical by construction.
//
//   node scripts/capture-prompt.ts --catalog data/live-cards.json \
//     --task "Draw a purple hexagon." --out data/prompt-svg.txt

import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { parseCardFile } from '../src/core/cards.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'

const { values } = parseArgs({
  options: {
    catalog: { type: 'string' },
    task: { type: 'string' },
    out: { type: 'string' },
    'tool-names': { type: 'string', default: '[]' },
  },
})

const task = values.task ?? 'Draw a purple hexagon.'
const config = { ...DEFAULT_HARNESS, thinking: 'off' as const }
// The task run's tool catalog: this is what the mounted model actually receives,
// so the trained capability must be tuned against the same rendering.
const tools = JSON.parse(values['tool-names'] ?? '[]') as never[]

const system = systemPrompt(tools, config.thinking, config.taskContract)
const prompt = renderPrompt([
  { role: 'system', text: system },
  { role: 'user', text: task },
], { thinking: config.thinking, historyEmptyThink: config.historyEmptyThink })

if (values.out !== undefined) {
  writeFileSync(values.out, prompt)
  console.log(`wrote ${values.out} (${prompt.length} chars)`)
}
// Print the System block on its own: a corpus builder only needs that prefix,
// since the User turn varies per sample.
const systemLine = prompt.slice(0, prompt.indexOf('\n\nUser: '))
console.log('--- system block ---')
console.log(systemLine)
console.log('--- prompt tail ---')
console.log(JSON.stringify(prompt.slice(-80)))
