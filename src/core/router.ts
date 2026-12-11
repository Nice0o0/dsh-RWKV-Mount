// The routing stage: before the task runs, the bare base model sees the user's
// request and the ready capability cards, and names the one it wants mounted.
//
// Routing is a single `decideStep` over a catalog holding exactly one
// capability tool plus the exit tool, so all the RWKV hardening in the base
// plugin still applies to the routing turn: the `<tool_call>` envelope repairs,
// recover-preamble, the duplicate gate, the loop guard and the format re-asks.
// That matters because the router runs on the bare base model, which is the
// least format-stable configuration available.
//
// The router only chooses. Mounting is the caller's job, and a routing failure
// never blocks the user's task: it degrades to "mount nothing" and the task
// still runs on the base model.

import { decideStep, type HarnessConfig, type StepHooks } from './agent.ts'
import { findCard, renderCatalogForRouter, type CapabilityCard, type ResolvedCard } from './cards.ts'
import { isFillerMessage } from './dispatch.ts'
import { EXIT_TOOL_ENTRY, type WireTool } from './tools.ts'
import { POLICY_UNTRUSTED_DATA, promptJSON } from './prompt.ts'
import type { Generator } from '../backend/generator.ts'
import type { HistoryItem } from './policy.ts'

/** Tool name the router calls to mount a capability. */
export const MOUNT_TOOL_NAME = 'mount_capability'
/** Tool name that ends routing with nothing mounted (shared with the agent exit tool). */
export const ROUTER_EXIT_TOOL_NAME = EXIT_TOOL_ENTRY.name

/**
 * The routing contract. Kept short on purpose: RWKV copies wording from the
 * prompt into its arguments, so every extra sentence is a new way to corrupt the
 * call.
 *
 * Declining goes through the *same* tool as mounting, with `id: "none"`. Making
 * `no_tool` a separate tool lost the choice in practice: the model wrote
 * `{"id":"svg-graphics","reason":"No capability fits the request."}` — the id list
 * on `mount_capability` pulled it away from the exit tool even while its reasoning
 * said "no capability fits". With one tool there is nothing to switch between, so
 * the decline is just another value of the same field.
 */
export const ROUTER_INSTRUCTIONS = `You choose which capability to install for the user's next request.
Read the request, then pick the single capability from the list that best fits what it asks for.
Choose by what the request needs, not by word overlap with a capability name.
If no capability fits, or the request is ordinary conversation, answer with id "none".

Output exactly one tool call and nothing else:
<tool_call>{"name":"mount_capability","arguments":{"id":"CAPABILITY_ID","reason":"one short sentence"}}</tool_call>

Never invent an id. Never explain the choice outside the tool call.`

/** The value that mounts nothing; spelled out in the tool description so the model does not have to infer it. */
export const NO_CAPABILITY = 'none'

/** The router's single capability tool, in the flat placeholder shape RWKV copies reliably. */
export function mountTool(ready: readonly CapabilityCard[]): WireTool {
  const ids = ready.map(card => card.id).join('|')
  return {
    name: MOUNT_TOOL_NAME,
    description: `Install the capability that best fits the next request. Put the capability id in id; use "${NO_CAPABILITY}" when no capability fits or the request is ordinary conversation. Put one short sentence in reason.`,
    // `none` leads the list so a decline is the first thing the model reads.
    arguments: promptJSON({ id: ids === '' ? `"${NO_CAPABILITY}"` : `${NO_CAPABILITY}|${ids}`, reason: 'why this capability fits, or why none does' }),
    dshName: MOUNT_TOOL_NAME,
    // `repairNativeValues` drops arguments whose keys are missing from
    // `schema.properties`, so both keys must be declared or the repaired call
    // arrives with no id at all.
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['id'],
    },
    native: true,
    toDsh: args => args,
    fromDsh: args => args,
  }
}

/**
 * The routing system prompt: the contract, the capability list, and the tool
 * catalog. The list lives in System so a session's repeated routes hit the
 * server's prefix cache; only the User task block changes between routes.
 */
export function routerSystemPrompt(ready: readonly CapabilityCard[], catalogText: string): string {
  const tool = mountTool(ready)
  // One tool only. A separate exit tool made the model pick between two
  // envelopes, and it kept choosing mount_capability while its reasoning said
  // "no capability fits" — see ROUTER_INSTRUCTIONS.
  const entries = [
    promptJSON({ name: tool.name, description: tool.description, arguments: JSON.parse(tool.arguments) as unknown }),
  ]
  return [
    ROUTER_INSTRUCTIONS,
    POLICY_UNTRUSTED_DATA,
    `Available capabilities:\n${catalogText}`,
    `<tools>[\n${entries.join(',\n')}\n]</tools>`,
  ].join('\n\n')
}

/** The routing history is just the raw task: the router must see exactly what the task will run against. */
export function routerHistory(task: string): HistoryItem[] {
  return [{ kind: 'user', text: task }]
}

export interface RouteDecision {
  /** Card to mount; absent means run the bare base model. */
  readonly card?: CapabilityCard
  /** Why the router chose it, as written, for the trace. */
  readonly reason: string
  /** 'model' when the router chose a card, 'exit' when it declined, 'no-cards' when there was nothing to offer, 'failed' on a backend error. */
  readonly via: 'model' | 'exit' | 'no-cards' | 'failed' | 'filler'
  /** Repairs the parser applied to the router's call. */
  readonly repairs: readonly string[]
  readonly generations: number
  readonly promptTokens: number
  readonly completionTokens: number
}

export interface RouteOptions {
  readonly task: string
  readonly resolved: readonly ResolvedCard[]
  readonly generator: Generator
  readonly config: HarnessConfig
  readonly hooks?: StepHooks
  readonly signal?: AbortSignal
  readonly sessionId?: string
  readonly cwd?: string
}

/**
 * Runs one routing step. Never throws for a bad model answer: an unparseable
 * route, an unknown id or a backend error all come back as a decline, so the
 * caller mounts nothing and the user's turn still runs.
 */
export async function routeCapability(options: RouteOptions): Promise<RouteDecision> {
  const { text: catalogText, ready } = renderCatalogForRouter(options.resolved)
  if (ready.length === 0) {
    return { reason: 'no capability cards available', via: 'no-cards', repairs: [], generations: 0, promptTokens: 0, completionTokens: 0 }
  }
  // Decline before spending a generation on a message with nothing to route on.
  // See `isFillerMessage`: 2.9B answers a bare acknowledgement by picking whatever
  // capability it read first, stably and at every temperature.
  if (isFillerMessage(options.task)) {
    return { reason: 'nothing to route on (acknowledgement)', via: 'filler', repairs: [], generations: 0, promptTokens: 0, completionTokens: 0 }
  }
  const result = await decideStep({
    history: routerHistory(options.task),
    tools: [mountTool(ready)],
    config: {
      ...options.config,
      // No protocol re-asks while routing.
      //
      // On an unmount-worthy turn the model often answers in prose ("谢谢 —
      // 不客气") instead of emitting a call. Re-asking tells it the answer was
      // wrong, so it produces a *call* to fix the format, and with only two ids to
      // choose from it picks one at random — a plain "谢谢" got routed to the SVG
      // capability that way, stably, at every temperature. A router that cannot
      // decide should mount nothing, so the first non-call answer stands as a
      // decline.
      protocolRetries: 0,
      // No retries for a rejected call either, for a different reason: routing
      // offers exactly one tool, so a mis-named call has no target a retry could
      // reach. RWKV answers "unknown tool" by trying near-synonyms — session
      // 6bee2fe2 produced `search` → `search_tool` → `search_tool` → `search_tool`
      // over four generations, none of which could ever resolve. A single decline
      // is the whole point of the stage; the task then runs on the bare base model.
      blockedRetries: 0,
    },
    generator: options.generator,
    rawSystem: routerSystemPrompt(ready, catalogText),
    ...options.hooks === undefined ? {} : { hooks: options.hooks },
    ...options.signal === undefined ? {} : { signal: options.signal },
    ...options.sessionId === undefined ? {} : { sessionId: options.sessionId },
    ...options.cwd === undefined ? {} : { cwd: options.cwd },
  })
  const base = {
    repairs: result.decision.type === 'tool' ? result.decision.repairs : [],
    generations: result.generations,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
  }
  // A decline or an unparseable answer both land here: the base plugin's
  // closeout already turned them into a final answer.
  if (result.decision.type !== 'tool') {
    return { ...base, reason: 'router mounted nothing', via: 'exit' }
  }
  const { tool, args } = result.decision
  if (tool.name !== MOUNT_TOOL_NAME) {
    const why = typeof args.reason === 'string' ? args.reason : ''
    return { ...base, reason: `${why} (ignored call to ${tool.name})`.trim(), via: 'exit' }
  }
  // RWKV often writes `{"name":"mount_capability","id":"svg-graphics","reason":"..."}`
  // — the id sits at the top level instead of inside `arguments`. The shared
  // decoder drops a top-level `id` on purpose (it belongs to OpenAI-style call
  // envelopes), so by the time the call reaches here the id is already gone:
  // `args` is empty and `rawArgs` only holds the original `arguments` value.
  // Recover it from the raw output instead of rejecting a call whose intent is
  // unambiguous.
  const recovered = recoverMountCall(result.decision.rawOutput ?? "")
  const id = pickId(args) || recovered.id
  const reason = (typeof args.reason === 'string' ? args.reason : '') || recovered.reason
  const repairs = [...base.repairs, ...id !== '' && pickId(args) === '' ? ['id_lifted_to_top'] : []]
  if (id === '') return { ...base, repairs, reason: 'router omitted the capability id', via: 'exit' }
  // `none` is the documented way to decline. Accept the exit tool's name too, in
  // case a checkpoint still reaches for it out of habit.
  const lower = id.toLowerCase()
  if (lower === NO_CAPABILITY || lower === EXIT_TOOL_ENTRY.name || lower === 'no-tool') {
    return { ...base, repairs, reason: reason === '' ? 'router declined' : reason, via: 'exit' }
  }
  const card = findCard(ready, id)
  if (card === undefined) return { ...base, repairs, reason: `${reason} (unknown id "${id}")`.trim(), via: 'exit' }
  return { card, reason, via: 'model', ...base, repairs }
}

/** The capability id under any of the keys the router plausibly writes. */
function pickId(args: Record<string, unknown>): string {
  for (const key of ['id', 'capability', 'capability_id', 'card', 'name']) {
    const value = args[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

/**
 * Reads `id`/`reason` straight out of the router's raw `<tool_call>` payload.
 * Only used when the decoded `arguments` came back empty, so it cannot override
 * a well-formed call.
 */
function recoverMountCall(output: string): { id: string; reason: string } {
  const start = output.indexOf('<tool_call>')
  if (start < 0) return { id: '', reason: '' }
  const end = output.indexOf('</tool_call>', start + '<tool_call>'.length)
  const payload = output.slice(start + '<tool_call>'.length, end < 0 ? undefined : end).trim()
  try {
    const parsed: unknown = JSON.parse(payload)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { id: '', reason: '' }
    const object = parsed as Record<string, unknown>
    // The id may also be nested one level down under `arguments` as a string.
    const nested = typeof object.arguments === 'string' ? safeParse(object.arguments) : object.arguments
    return {
      id: pickId(object) || (typeof nested === 'object' && nested !== null ? pickId(nested as Record<string, unknown>) : ''),
      reason: typeof object.reason === 'string'
        ? object.reason
        : typeof nested === 'object' && nested !== null && typeof (nested as Record<string, unknown>).reason === 'string'
          ? String((nested as Record<string, unknown>).reason)
          : '',
    }
  } catch {
    return { id: '', reason: '' }
  }
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Wraps a backend failure into a decline: a router outage must not cost the user their turn. */
export async function routeOrDecline(options: RouteOptions): Promise<RouteDecision> {
  try {
    return await routeCapability(options)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    const message = error instanceof Error ? error.message : String(error)
    return { reason: `routing failed: ${message}`, via: 'failed', repairs: [], generations: 0, promptTokens: 0, completionTokens: 0 }
  }
}
