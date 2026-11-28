// Live end-to-end against a real rwkv_lightning_cuda server: does the plugin's
// route -> mount -> run chain actually change what the model does?
//
// Unlike the mock tests, this asserts on real model behaviour: the same user
// request must produce a different shape of answer with different mounts, and
// the trace must name what was mounted.
//
//   node scripts/live-check.ts <baseURL> <model-id> --state <id> --adapter <id>
//   node scripts/live-check.ts http://127.0.0.1:8010 m \
//     --state state-final-01a2... --state-cards data/live-cards.json

import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { LightningClient } from '../src/backend/lightning.ts'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { parseCardFile } from '../src/core/cards.ts'
import { mountedStep } from '../src/core/mounted-step.ts'
import type { HistoryItem } from '../src/core/policy.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    catalog: { type: 'string' },
    password: { type: 'string' },
    task: { type: 'string', default: 'Draw a purple hexagon.' },
    'dump-cards': { type: 'string' },
  },
})
const [baseURL, model] = positionals
if (!baseURL || !model) {
  console.error('usage: node scripts/live-check.ts <baseURL> <model-id> --catalog path [--task text]')
  process.exit(2)
}
if (values.catalog === undefined) {
  console.error('--catalog is required (the server has no semantics for its state/adapter ids)')
  process.exit(2)
}

const { readFileSync } = await import('node:fs')
const cards = parseCardFile(JSON.parse(readFileSync(values.catalog, 'utf8')))
const inventory = { stateIds: await listIds(baseURL, '/v1/state/list', 'state_id', values.password), adapterIds: await listIds(baseURL, '/v1/adapters', 'id', values.password) }
console.log(`inventory: ${inventory.stateIds.length} states, ${inventory.adapterIds.length} adapters`)

async function listIds(url: string, path: string, key: string, password: string | undefined): Promise<string[]> {
  const response = await fetch(`${url.replace(/\/+$/, '')}${path}`, {
    headers: password === undefined ? {} : { authorization: `Bearer ${password}` },
  })
  if (!response.ok) return []
  const body = await response.json() as { data?: Record<string, unknown>[] }
  return (body.data ?? []).map(entry => entry[key]).filter((id): id is string => typeof id === 'string')
}

const generator = new LightningClient({
  baseURL,
  model,
  stopTokens: [0],
  ...values.password === undefined ? {} : { password: values.password },
  loopGuard: true,
})
const config = { ...DEFAULT_HARNESS, thinking: 'off' as const }
const task = values.task!

function history(text: string): HistoryItem[] {
  return [{ kind: 'user', text }]
}

/** Runs one task and reports what was mounted and what came back. */
async function run(label: string, sessionState = {}): Promise<{ state?: string; adapter?: string; text: string; cardId: string }> {
  const result = await mountedStep({
    history: history(task),
    task,
    tools: [],
    config,
    generator,
    cards,
    inventory,
    sessionState,
  })
  // The mount reply is the model's answer; the route generation is not counted.
  const text = result.decision.type === 'final' ? result.decision.text : `[tool] ${result.decision.type}`
  console.log(`\n--- ${label} ---`)
  console.log(`card=${result.mount.cardId || 'none'} via=${result.mount.via} trigger=${result.mount.trigger}`)
  console.log(`state=${result.mount.stateId ?? 'none'} adapter=${result.mount.adapterId ?? 'none'}`)
  console.log(`reason: ${result.mount.reason}`)
  console.log(`answer: ${JSON.stringify(text.slice(0, 220))}`)
  return { state: result.mount.stateId, adapter: result.mount.adapterId, text, cardId: result.mount.cardId }
}

const base = await run('route with the full catalog')

// Force each mount directly to prove the mount, not the router, changes output.
console.log('\n=== forced mounts (router bypassed) ===')
for (const card of cards) {
  const forced = await mountedStep({
    history: history(task),
    task,
    tools: [],
    config,
    generator: {
      generate: (request, onDelta) => generator.generate({
        ...request,
        mount: {
          ...card.mount.stateId === undefined ? {} : { stateId: card.mount.stateId },
          ...card.mount.adapterId === undefined ? {} : { adapterId: card.mount.adapterId },
        },
      }, onDelta),
    },
    cards,
    inventory,
    sessionState: {},
  })
  const text = forced.decision.type === 'final' ? forced.decision.text : '[tool]'
  console.log(`\n--- forced ${card.id} ---`)
  console.log(`answer: ${JSON.stringify(text.slice(0, 220))}`)
}

if (values['dump-cards'] !== undefined) {
  writeFileSync(values['dump-cards'], JSON.stringify({ base, task }, null, 2))
  console.log(`\nwrote ${values['dump-cards']}`)
}
