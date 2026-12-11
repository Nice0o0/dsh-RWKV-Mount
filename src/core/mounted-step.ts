// One DSH request, end to end: route the capability, mount it, then run the
// task on the mounted model with the user's original prompt.
//
// The three stages are deliberately separate generations, because RWKV needs
// the routing decision and the task to be different prompts:
//
//   1. route   bare base model + capability cards -> one mount_capability call
//   2. mount   resolve the card into a stateId/adapterId for this request
//   3. run     the mounted model gets the original task, unchanged
//
// Mounting is per request, not per process: rwkv_lightning_cuda copies the
// state into the batch slot and binds the adapter at admission, so consecutive
// requests can run different capabilities off one loaded base model.
//
// Pure module: no DSH runtime, so the whole flow is testable against a mock
// backend.

import { decideStep, type GenerationTrace, type HarnessConfig, type StepHooks, type StepInput, type StepResult } from './agent.ts'
import { resolveCatalog, type CapabilityCard, type ResolvedCard, type ServerInventory } from './cards.ts'
import { applyRouteResult, DEFAULT_ROUTE_POLICY, dispatchRoute, recordKeptMessage, type RoutePolicy, type SessionMountState } from './dispatch.ts'
import type { DirectiveMount } from './directives.ts'
import { routeOrDecline, type RouteDecision } from './router.ts'
import type { Generator, Mount } from '../backend/generator.ts'
import type { HistoryItem } from './policy.ts'
import type { WireTool } from './tools.ts'

/** Where a mounted capability came from, for the trace. */
export interface MountTrace {
  readonly cardId: string
  readonly trigger: string
  readonly reason: string
  readonly via: RouteDecision['via']
  readonly stateId?: string
  readonly adapterId?: string
  readonly adapterScale?: number
  readonly repairs: readonly string[]
  readonly generations: number
  readonly promptTokens: number
  readonly completionTokens: number
}

export interface MountedStepInput {
  /** DSH's history for this request, already converted by the host. */
  readonly history: readonly HistoryItem[]
  /** Task text the router sees; the last user message, verbatim. */
  readonly task: string
  readonly tools: readonly WireTool[]
  readonly config: HarnessConfig
  /** The bare base model: used for routing and as the fallback executor. */
  readonly generator: Generator
  /** The catalog as authored. */
  readonly cards: readonly CapabilityCard[]
  readonly inventory: ServerInventory
  readonly sessionState: SessionMountState
  readonly policy?: RoutePolicy
  readonly signal?: AbortSignal
  readonly sessionId?: string
  readonly cwd?: string
  readonly hooks?: StepHooks
  readonly systemHead?: string
  /** Called with the trace of each routing generation. */
  readonly onRouteTrace?: (trace: GenerationTrace) => void
  /** Called once the mount is chosen and before the task generation starts. */
  readonly onMountDecided?: (mount: MountTrace) => void
  /** Relay-card store hooks when `historyMode: 'relay'` is enabled. */
  readonly relay?: StepInput['relay']
  /**
   * A directive parsed out of the user's message (`@mount:`, `@state:`, …).
   * When present it replaces the router for this request; the session mount is
   * left untouched, because a one-off instruction should not persist.
   */
  readonly directive?: DirectiveMount
  /**
   * Mount for the routing generation itself (`routerStateId` / `routerAdapterId`
   * in settings). Routing on a bare base model is the least format-stable
   * configuration; a checkpoint that reliably emits tool calls makes a better
   * router. Absent or empty routes on the base model.
   */
  readonly routerMount?: Mount
}

export interface MountedStepResult extends StepResult {
  readonly mount: MountTrace
  readonly sessionState: SessionMountState
}

/** Card ids the router may currently choose. */
function availableIds(resolved: readonly ResolvedCard[]): string[] {
  return resolved.filter(entry => entry.status.kind === 'ready').map(entry => entry.card.id)
}

function mountOf(card: CapabilityCard): Mount {
  return {
    ...card.mount.stateId === undefined ? {} : { stateId: card.mount.stateId },
    ...card.mount.adapterId === undefined ? {} : { adapterId: card.mount.adapterId },
    ...card.mount.adapterScale === undefined ? {} : { adapterScale: card.mount.adapterScale },
    ...card.mount.adapterVersion === undefined ? {} : { adapterVersion: card.mount.adapterVersion },
  }
}

/**
 * `Generator` view that forces one mount onto every request. The task run gets
 * this wrapper, so each generation inside `decideStep` — including the re-asks
 * and the closeout — stays on the mounted capability instead of silently
 * dropping back to the base model.
 */
export function withMount(inner: Generator, mount: Mount): Generator {
  return {
    generate: (request, onDelta) => inner.generate({ ...request, mount }, onDelta),
  }
}

/** True when the mount changes nothing, so the wrapper can be skipped. */
function isEmptyMount(mount: Mount): boolean {
  return Object.keys(mount).length === 0
}

export async function mountedStep(input: MountedStepInput): Promise<MountedStepResult> {
  const policy = input.policy ?? DEFAULT_ROUTE_POLICY
  const resolved = resolveCatalog(input.cards, input.inventory)
  const available = availableIds(resolved)
  const mountedCard = input.sessionState.cardId === undefined
    ? undefined
    : input.cards.find(card => card.id === input.sessionState.cardId)

  // A directive in the message overrides the router for this request. The user
  // named the artifact, so guessing would be strictly worse, and it costs no
  // generation. One-shot: the session mount is left untouched afterwards.
  const explicit = input.directive
  const directiveCard = explicit?.cardId === undefined
    ? undefined
    : input.cards.find(card => card.id.toLowerCase() === explicit.cardId!.toLowerCase())
  const forcedStateId = explicit?.stateId !== undefined
    ? (explicit.stateId === '' ? undefined : explicit.stateId)
    : directiveCard?.mount.stateId
  const forcedAdapterId = explicit?.adapterId !== undefined
    ? (explicit.adapterId === '' ? undefined : explicit.adapterId)
    : directiveCard?.mount.adapterId
  const forcedAdapterScale = forcedAdapterId === undefined
    ? undefined
    : (explicit?.adapterScale ?? directiveCard?.mount.adapterScale)
  const forced: Mount | undefined = explicit === undefined || (explicit.none !== true && directiveCard === undefined
    && explicit.stateId === undefined && explicit.adapterId === undefined && explicit.adapterScale === undefined)
    ? undefined
    : explicit.none
      ? {}
      : {
        ...forcedStateId === undefined ? {} : { stateId: forcedStateId },
        ...forcedAdapterId === undefined ? {} : { adapterId: forcedAdapterId },
        ...forcedAdapterScale === undefined ? {} : { adapterScale: forcedAdapterScale },
      }

  const dispatch = forced !== undefined
    ? { trigger: 'directive' as const, route: false }
    : dispatchRoute({
      state: input.sessionState,
      policy,
      text: input.task,
      available,
      ...mountedCard === undefined ? {} : { mountedCard },
    })

  let decision: RouteDecision | undefined
  if (dispatch.route) {
    const routeHooks: StepHooks | undefined = input.onRouteTrace === undefined
      ? undefined
      : { trace: input.onRouteTrace }
    decision = await routeOrDecline({
      task: input.task,
      resolved,
      // The routing generation may itself be mounted (`routerStateId` /
      // `routerAdapterId`): a bare base model is the least format-stable
      // configuration, so a checkpoint that reliably emits tool calls makes a
      // better router. Empty explicitly forces `{}` so a model's fallback
      // stateId/adapterId never leaks into routing.
      generator: withMount(
        input.generator,
        input.routerMount === undefined || isEmptyMount(input.routerMount) ? {} : input.routerMount,
      ),
      // Routing is a single decision; thinking only burns tokens here and the
      // bare base model reasons least reliably. The rest of the harness
      // (repairs, gates, re-asks) still applies.
      config: { ...input.config, thinking: 'off' },
      ...routeHooks === undefined ? {} : { hooks: routeHooks },
      ...input.signal === undefined ? {} : { signal: input.signal },
      ...input.sessionId === undefined ? {} : { sessionId: `route:${input.sessionId}` },
      ...input.cwd === undefined ? {} : { cwd: input.cwd },
    })
  }

  // The session keeps what the router decided; `keep` bumps messagesSinceRoute
  // so `refreshEvery` actually counts kept turns, while one-shot directives
  // leave the session state untouched.
  const sessionState = decision !== undefined
    ? applyRouteResult(input.sessionState, { card: decision.card, via: decision.via, routedOn: input.task })
    : forced !== undefined
      ? input.sessionState
      : recordKeptMessage(input.sessionState)

  // On `keep` the previously mounted card still applies; on a route the fresh
  // decision wins, including an explicit decline. A directive bypasses both.
  const effectiveCard = forced !== undefined ? directiveCard : decision === undefined ? mountedCard : decision.card
  const mount: Mount = forced !== undefined ? forced : effectiveCard === undefined ? {} : mountOf(effectiveCard)
  const mountTrace: MountTrace = {
    cardId: effectiveCard?.id ?? '',
    trigger: dispatch.trigger,
    reason: forced !== undefined
      ? (explicit?.none === true ? '用户要求不挂载（@unmount）' : '用户直接指定（指令）')
      : decision?.reason ?? 'kept the mounted capability',
    via: forced !== undefined ? (explicit?.none === true ? 'exit' : 'model') : decision?.via ?? 'exit',
    ...mount.stateId === undefined ? {} : { stateId: mount.stateId },
    ...mount.adapterId === undefined ? {} : { adapterId: mount.adapterId },
    ...mount.adapterScale === undefined ? {} : { adapterScale: mount.adapterScale },
    repairs: decision?.repairs ?? [],
    generations: decision?.generations ?? 0,
    promptTokens: decision?.promptTokens ?? 0,
    completionTokens: decision?.completionTokens ?? 0,
  }

  // Always wrap with `withMount(…, mount)` — including `{}` — so a bare-base
  // decision (`no_tool`, `@unmount`, filler) explicitly overrides any fallback
  // `stateId` / `adapterId` configured on the model.
  input.onMountDecided?.(mountTrace)
  const generator = withMount(input.generator, mount)

  const step = await decideStep({
    history: input.history,
    tools: input.tools,
    config: input.config,
    generator,
    ...input.hooks === undefined ? {} : { hooks: input.hooks },
    ...input.relay === undefined ? {} : { relay: input.relay },
    ...input.signal === undefined ? {} : { signal: input.signal },
    ...input.sessionId === undefined ? {} : { sessionId: input.sessionId },
    ...input.cwd === undefined ? {} : { cwd: input.cwd },
    // A card that declares a `system` block replaces the harness instructions for
    // this run. The mounted artifact only behaves as trained under the prefix it
    // was trained on, and a short capability contract is a different prefix from
    // the harness's coding instructions.
    ...effectiveCard?.system !== undefined
      ? { rawSystem: effectiveCard.system }
      : input.systemHead === undefined ? {} : { systemHead: input.systemHead },
  })

  return {
    ...step,
    // Route and task token counts are reported separately by the caller; the
    // step's own counts stay the task's.
    promptTokens: step.promptTokens,
    completionTokens: step.completionTokens,
    mount: mountTrace,
    sessionState,
  }
}
