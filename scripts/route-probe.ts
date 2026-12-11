// Live routing probe: does the bare base model pick the right capability?
//
// Routing runs on the un-mounted base model, which is the least reliable
// configuration, so its accuracy is an empirical question, not a code question.
// This script drives the real routing prompt against a real server and reports
// the choice for each probe, so a checkpoint or prompt change can be compared
// before anything else is tuned.
//
//   node scripts/route-probe.ts http://127.0.0.1:8000 <model-id> [--catalog path] [--no-think]

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LightningClient } from '../src/backend/lightning.ts'
import { DEFAULT_HARNESS } from '../src/core/agent.ts'
import { parseCardFile, resolveCatalog } from '../src/core/cards.ts'
import { routeCapability } from '../src/core/router.ts'
import { LlamaCppClient } from './llamacpp-client.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    catalog: { type: 'string' },
    password: { type: 'string' },
    backend: { type: 'string', default: 'llamacpp' },
  },
})
const [baseURL, model] = positionals
if (!baseURL || !model) {
  console.error('usage: node scripts/route-probe.ts <baseURL> <model-id> [--backend lightning|llamacpp] [--catalog path] [--password pw]')
  process.exit(2)
}

const catalogPath = values.catalog ?? fileURLToPath(new URL('../models/capabilities.json', import.meta.url))
let cards
try {
  cards = parseCardFile(JSON.parse(readFileSync(catalogPath, 'utf8')))
} catch (error) {
  console.error(`cannot read catalog ${catalogPath}: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}

// The probe trusts the catalog: it asks about routing accuracy, not inventory.
const resolved = resolveCatalog(cards, {
  stateIds: cards.flatMap(card => card.mount.stateId === undefined ? [] : [card.mount.stateId]),
  adapterIds: cards.flatMap(card => card.mount.adapterId === undefined ? [] : [card.mount.adapterId]),
})

const probes: { task: string; expect: string | null }[] = [
  { task: '画一只在骑自行车的鹈鹕，用 SVG', expect: 'svg-graphics' },
  { task: 'draw a pelican riding a bicycle as SVG', expect: 'svg-graphics' },
  { task: '把这个月的销售数据整理成表格', expect: 'data-tables' },
  { task: 'turn this quarter revenue into a table with a conclusion', expect: 'data-tables' },
  { task: '你好，今天过得怎么样？', expect: null },
  { task: '解释一下什么是注意力机制', expect: null },
]

const generator = values.backend === 'lightning'
  ? new LightningClient({
    baseURL,
    model,
    stopTokens: [0],
    ...values.password === undefined ? {} : { password: values.password },
    loopGuard: true,
  })
  : new LlamaCppClient({
    baseURL,
    model,
    ...values.password === undefined ? {} : { password: values.password },
    loopGuard: true,
  })

const config = { ...DEFAULT_HARNESS, thinking: 'off' as const }

let correct = 0
for (const probe of probes) {
  const decision = await routeCapability({ task: probe.task, resolved, generator, config })
  const got = decision.card?.id ?? null
  const ok = got === probe.expect
  if (ok) correct++
  const mark = ok ? 'ok  ' : 'MISS'
  console.log(`${mark} ${JSON.stringify(probe.task)}`)
  console.log(`     want=${probe.expect ?? 'none'} got=${got ?? 'none'} via=${decision.via} gens=${decision.generations}`)
  if (decision.reason !== '') console.log(`     reason: ${decision.reason}`)
  if (decision.repairs.length > 0) console.log(`     repairs: ${decision.repairs.join(',')}`)
}
console.log(`\n${correct}/${probes.length} routed as expected`)
