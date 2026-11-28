// Post-training health check for a state or adapter.
//
// The lesson that motivated this script: a low training loss does not mean the
// artifact is usable. Two failures shipped through four hyper-parameter sweeps
// because nobody checked the artifact before trusting it:
//   * a state that makes the model emit EOS immediately, for every prompt;
//   * an adapter whose D matrix is so large that only scale ≈ 0.1 produces text
//     and the default scale = 1 produces an empty answer.
//
// So the check is behavioural, not numeric: prompt the mounted model, look at
// what actually comes back, and refuse anything that does not answer.
//
//   node scripts/health-check.ts --state <state-id> [--state <id> ...]
//   node scripts/health-check.ts --adapter <id>[,<id>...] [--scales 0,0.1,0.5,1,2]
//   node scripts/health-check.ts --state <id> --adapter <id> --url http://127.0.0.1:8010

import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8010' },
    model: { type: 'string', default: 'm' },
    state: { type: 'string', multiple: true, default: [] },
    adapter: { type: 'string' },
    scales: { type: 'string', default: '0,0.1,0.5,1,2' },
    tokens: { type: 'string', default: '80' },
  },
})

const base = values.url!.replace(/\/+$/, '')
const maxTokens = Number(values.tokens)
const scales = values.scales!.split(',').map(Number)

/**
 * Prompts chosen so a healthy mount produces recognisable text *and* keeps
 * answering things outside its specialisation:
 *  - plain: a greeting every working model answers;
 *  - off-topic: arithmetic, which a specialised mount must still handle;
 *  - capability: the task the mount was trained for.
 *
 * The off-topic probe is what catches an over-strong mount: at scale 1 this
 * adapter answered "2+2?" with an <svg> document, which a two-prompt check that
 * only looks for empty output would have scored as healthy.
 */
const PROBES = [
  { label: 'plain', prompt: 'User: Say hello in one short sentence.\n\nAssistant: <think></think>', expect: 'text' },
  { label: 'off-topic', prompt: 'User: What is 2+2?\n\nAssistant: <think></think>', expect: 'no-svg' },
  { label: 'capability', prompt: 'You write SVG markup. Reply with one complete <svg> element and nothing else.\n\nUser: Draw a red circle.\n\nAssistant: <think></think>', expect: 'svg' },
] as const

interface ProbeResult {
  readonly label: string
  readonly text: string
  readonly finish: string
}

async function probe(prompt: string, label: string, mount: Record<string, unknown>): Promise<ProbeResult> {
  const response = await fetch(`${base}/v1/batch/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: values.model,
      contents: [prompt],
      max_tokens: maxTokens,
      temperature: 0.3,
      top_k: 65536,
      top_p: 0.85,
      stream: false,
      chunk_size: 1,
      ...mount,
    }),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 160)
    return { label, text: `[HTTP ${response.status}] ${detail}`, finish: 'error' }
  }
  const body = await response.json() as { choices?: { message?: { content?: string }; finish_reason?: string }[] }
  const choice = body.choices?.[0]
  return { label, text: choice?.message?.content ?? '', finish: choice?.finish_reason ?? 'unknown' }
}

/** A usable answer has real text after removing the EOS byte the corpus trains. */
function verdictOf(result: ProbeResult, expect: 'text' | 'no-svg' | 'svg'): { ok: boolean; reason: string } {
  if (result.finish === 'error') return { ok: false, reason: 'request rejected' }
  const body = result.text.split('\u0000')[0]!.trim()
  if (body === '') {
    // The exact failure this script exists for: the mount pushes the model to EOS.
    return { ok: false, reason: result.text.includes('\u0000') ? 'emits EOS immediately' : 'empty answer' }
  }
  if (/^(?:<think>)?\s*$/.test(body)) return { ok: false, reason: 'only a think block' }
  const hasSvg = /<svg\b/.test(body)
  if (expect === 'no-svg' && hasSvg) {
    // An over-strong mount answers everything with its trained shape.
    return { ok: false, reason: 'answers off-topic with svg' }
  }
  if (expect === 'svg' && !hasSvg) return { ok: false, reason: 'no svg on capability probe' }
  return { ok: true, reason: 'ok' }
}

async function checkMount(mountLabel: string, mount: Record<string, unknown>): Promise<boolean> {
  console.log(`\n### ${mountLabel}`)
  let allOk = true
  for (const { label, prompt, expect } of PROBES) {
    const result = await probe(prompt, label, mount)
    const verdict = verdictOf(result, expect)
    if (!verdict.ok) allOk = false
    const preview = JSON.stringify(result.text.split('\u0000')[0]!.slice(0, 64))
    console.log(`  ${label.padEnd(11)} ${verdict.ok ? 'ok  ' : 'FAIL'} ${verdict.reason.padEnd(26)} ${preview}`)
  }
  return allOk
}

console.log(`endpoint: ${base}`)

// Baseline first: if the bare model cannot answer, every mount will look broken.
const baselineOk = await checkMount('baseline (no mount)', {})
if (!baselineOk) {
  console.log('\nThe bare model does not answer these probes; fix the prompt or the server before judging any mount.')
}

const states = values.state ?? []
for (const stateId of states) {
  await checkMount(`state ${stateId}`, { state_id: stateId })
}

if (values.adapter !== undefined) {
  for (const adapterId of values.adapter.split(',').map(item => item.trim()).filter(Boolean)) {
    // Sweep the scale: an adapter that only works near zero is unusable at the
    // default scale = 1, and that is invisible from the loss curve.
    for (const scale of scales) {
      await checkMount(`adapter ${adapterId} @ scale ${scale}`, { adapter_id: adapterId, adapter_scale: scale })
    }
  }
}

console.log('\nA mount passes only when every probe answers. `emits EOS immediately` means the')
console.log('artifact was trained into a terminator: retrain with more varied data, not a lower LR.')
