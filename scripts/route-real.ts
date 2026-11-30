/**
 * Drive the plugin's real router against a live engine.
 *
 * Uses the shipped code paths — `parseCardFile`, `resolveCatalog` and
 * `routeCapability` — with a Generator that talks to rwkv_lightning_cuda, so the
 * whole routing turn runs: real system prompt, <tool_call> envelope, repair
 * pass, filler gate and protocolRetries=0.
 *
 *   node --experimental-strip-types scripts/route-real.ts [--model ID] [--port N]
 */

import { readFileSync } from 'node:fs'

import { routeCapability } from '../src/core/router.ts'
import { parseCardFile, resolveCatalog } from '../src/core/cards.ts'
import type { Generator, GenerateRequest, GenerateResult } from '../src/backend/generator.ts'

const argv = process.argv.slice(2)
const flag = (name: string, fallback: string): string => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1]! : fallback
}
const MODEL = flag('model', 'rwkv7-g1l-7.2b-w8a16')
const PORT = flag('port', '8010')
const CATALOG = flag('catalog', 'G:/dsh-rwkv-esaygo/dsh-rwkv-mount/models/capabilities.json')

/** Fake inventory: every id the catalog references, as the live server reports them. */

/** Generator that sends the task in the user turn next to the plugin's System prompt. */
function taskGenerator(task: string): Generator {
  return {
    async generate(req: GenerateRequest): Promise<GenerateResult> {
      const res = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: req.prompt },
            { role: 'user', content: task },
          ],
          max_tokens: req.maxTokens,
          temperature: 0.001,
        }),
      })
      if (!res.ok) throw new Error(`engine ${res.status}: ${(await res.text()).slice(0, 300)}`)
      const json = (await res.json()) as {
        choices: { message: { content: string }; finish_reason: string }[]
      }
      const choice = json.choices[0]!
      let text = choice.message.content
      let stop: string | undefined
      for (const s of req.stops) {
        const at = text.indexOf(s)
        if (at >= 0) {
          text = text.slice(0, at)
          stop = s
          break
        }
      }
      return {
        text,
        finish: stop === undefined ? (choice.finish_reason as GenerateResult['finish']) : 'stop',
        ...stop === undefined ? {} : { stop },
      }
    },
  }
}

/** Ask the server what it can actually mount right now. */
async function liveInventory(): Promise<{ stateIds: string[]; adapterIds: string[] }> {
  const get = async (path: string): Promise<Record<string, unknown>[]> => {
    const res = await fetch(`http://127.0.0.1:${PORT}${path}`)
    if (!res.ok) return []
    const json = (await res.json()) as { data?: Record<string, unknown>[] }
    return json.data ?? []
  }
  const states = await get('/v1/state/list')
  const adapters = await get('/v1/adapters')
  return {
    stateIds: states.flatMap(s => (typeof s['state_id'] === 'string' ? [s['state_id']] : [])),
    adapterIds: adapters.flatMap(a => {
      const id = a['adapter_id'] ?? a['id']
      return typeof id === 'string' ? [id] : []
    }),
  }
}

async function main(): Promise<void> {
  const cards = parseCardFile(JSON.parse(readFileSync(CATALOG, 'utf8')))
  const inventory = await liveInventory()
  const resolved = resolveCatalog(cards, inventory)

  console.log(`server: ${inventory.stateIds.length} state(s), ${inventory.adapterIds.length} adapter(s)`)
  for (const entry of resolved) {
    const detail = entry.status.kind === 'missing' ? ` (${entry.status.missing.join(', ')})` : ''
    console.log(`  card ${entry.card.id.padEnd(14)} ${entry.status.kind}${detail}`)
  }
  const ready = resolved.filter(r => r.status.kind === 'ready')
  if (ready.length === 0) {
    console.log('\nnothing is ready on this server; every turn would decline')
    return
  }
  const readyIds = new Set(ready.map(r => r.card.id))

  const config = {
    maxTokens: 200,
    sampling: { temperature: 0, topP: 1 },
    stops: ['\u0000', '\n\nUser:'],
    protocolRetries: 0,
  }

  // A task whose capability is not mounted on this server must decline, so the
  // expectation follows the live inventory instead of the full catalog.
  const cases: [string, string][] = ([
    ['画一只猫', 'svg-graphics'],
    ['帮我画个红色的圆', 'svg-graphics'],
    ['把这张表转成 markdown：Country | Population，China | 1400000000', 'data-tables'],
    ['主人我下班了好累，陪我说说话', 'neko'],
    ['你好呀', 'none'],
    ['谢谢', 'none'],
    ['一年有多少天', 'none'],
    ['用 mermaid 画个流程图', 'none'],
    ['写一首关于猫的诗', 'none'],
  ] as [string, string][]).map(([task, want]) => [task, readyIds.has(want) ? want : 'none'])

  let ok = 0
  for (const [task, want] of cases) {
    const decision = await routeCapability({
      task,
      resolved,
      generator: taskGenerator(task),
      config,
    })
    const got = decision.card?.id ?? 'none'
    const hit = got === want
    if (hit) ok++
    console.log(
      `${hit ? 'OK  ' : 'MISS'} ${task.slice(0, 30).padEnd(32)} ` +
      `want=${want.padEnd(14)} got=${String(got).padEnd(14)} ` +
      `via=${decision.via} gens=${decision.generations} | ${decision.reason.slice(0, 46)}`,
    )
  }
  console.log(`\n${ok}/${cases.length} correct`)
}

await main()
