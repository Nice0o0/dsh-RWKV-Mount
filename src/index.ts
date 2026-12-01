// DSH plugin `rwkv-mount`: registers the `rwkv-mount` provider, whose every
// request is routed, mounted and then executed on the mounted model.
//
// The provider id is not `rwkv` on purpose: `dsh-rwkv-plugin` registers that one,
// and two adapters on one id fight over the same route.
//
// Differs from `dsh-rwkv-plugin` in one respect only: that plugin streams
// straight into `decideStep`, while this one first asks the bare base model
// which capability to install, then runs the task with that state/adapter bound
// to the request. Everything below the routing layer — the wire format, parser
// repairs, duplicate gate, worklist folding — is the same code.

import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { RwkvMountAdapter, type AdapterSettings, type ModelConfig } from './adapter.ts'
import { DEFAULT_HARNESS } from './core/agent.ts'
import { DEFAULT_SEARCH_CALL_BUDGET, type EditMode, type HistoryMode } from './core/defaults.ts'
import { DEFAULT_ROUTE_POLICY } from './core/dispatch.ts'
import { resolveHistoryModeConfig } from './core/history-mode.ts'
import { handleCatalogRoute, handleTraceRoute, type CatalogRouteSettings } from './routes.ts'
import { TraceLocation } from './traces.ts'

export const name = 'rwkv-mount'
export const inject = ['llm']

export interface Settings {
  models: ModelConfig[]
  /** Path to the capability catalog JSON; empty disables routing entirely. */
  catalogPath: string
  /** Route every message instead of keeping the session's mount. */
  routeEveryMessage: boolean
  /** Re-route when a message looks like a different topic. */
  routeOnTopicShift: boolean
  /** Jaccard similarity below which a message counts as a new topic. */
  topicShiftThreshold: number
  /** Route again after this many messages; 0 keeps the mount until the topic changes. */
  refreshEveryMessages: number
  /** Mount a state/adapter for the routing step itself; empty routes on the bare base model. */
  routerStateId: string
  routerAdapterId: string
  /** Pin every request to this mount, bypassing the router. Empty = route as usual. */
  fixedStateId: string
  fixedAdapterId: string
  fixedAdapterScale: number
  thinking: 'off' | 'full'
  historyEmptyThink: boolean
  maxSteps: number
  maxConsecutiveFailures: number
  protocolRetries: number
  blockedRetries: number
  decisionMaxTokens: number
  answerMaxTokens: number
  sampling: {
    temperature: number
    topK: number
    topP: number
    presencePenalty: number
    frequencyPenalty: number
    penaltyDecay: number
  }
  taskContract: string
  toolMode: 'mapped' | 'passthrough'
  toolNames: 'trained' | 'dsh'
  excludeTools: string[]
  currentDate: boolean
  timeZone: string
  loopGuard: boolean
  outputRepairs: boolean
  guards: boolean
  duplicateGateMode: 'epoch' | 'bounded' | 'adjacent' | 'off'
  answerOpenerMode: 'default' | 'zh-only' | 'none'
  fallbackSummary: boolean
  editMode: EditMode
  historyMode: HistoryMode
  recordTraces: boolean
  traceDir: string
}

export type Config = { providers: string[] } & { [K in keyof Settings]: Volatile<Settings[K]> }

const Model = z.object({
  id: z.string().required().description('Model id selected in DSH (provider/model route).'),
  name: z.string().description('Display name.'),
  baseURL: z.string().required().description('rwkv_lightning_cuda server root, e.g. http://127.0.0.1:8000.'),
  model: z.string().required().description('Upstream model id from /v1/models.'),
  apiKey: z.string().description('rwkv_lightning --password value.'),
  headers: z.dict(z.string()).description('Extra request headers (Cloudflare Access service token).'),
  contextWindow: z.natural().description('Context window advertised to DSH.'),
  stateId: z.string().description('Fallback state mounted when the catalog routes nothing; empty = zero state.'),
  adapterId: z.string().description('Fallback adapter when the catalog routes nothing; empty = none.'),
  thinking: z.union(['off', 'full']).description('Overrides the global wire for this model.'),
  historyEmptyThink: z.boolean().description('Overrides historyEmptyThink for this model.'),
})

export const Config = z.object({
  /**
   * Provider id this adapter serves.
   *
   * Deliberately *not* `rwkv`: `dsh-rwkv-plugin` registers that id, and two
   * adapters on one provider id fight over the same route — whichever loads last
   * wins, so models configured for one plugin silently resolve through the other.
   * A distinct id lets both be installed side by side, which is exactly what a
   * migration needs.
   */
  providers: z.array(z.string()).default(['rwkv-mount']).description('Provider routes this adapter serves.'),
  models: z.array(Model).default([]).volatile(),
  catalogPath: z.string().default('')
    .description('Capability catalog JSON path. Empty: no routing, every request runs on the model config\'s state/adapter.').volatile(),
  routeEveryMessage: z.boolean().default(false)
    .description('Route every user message instead of keeping the session mount. Costs one generation per message plus a cold prefix cache on each change.').volatile(),
  routeOnTopicShift: z.boolean().default(true)
    .description('Re-route when a message looks like a different topic than the mounted capability.').volatile(),
  topicShiftThreshold: z.number().default(DEFAULT_ROUTE_POLICY.topicShiftThreshold ?? 0.05)
    .description('Jaccard similarity of content bigrams below which a message counts as a new topic.').volatile(),
  refreshEveryMessages: z.natural().default(0)
    .description('Re-route after this many messages; 0 keeps the mount until the topic changes.').volatile(),
  routerStateId: z.string().default('')
    .description('State mounted for the routing step itself. Empty: route on the bare base model.').volatile(),
  routerAdapterId: z.string().default('')
    .description('Adapter mounted for the routing step itself.').volatile(),
  fixedStateId: z.string().default('')
    .description('Pin every request to this state, bypassing the router. Empty: route as usual.').volatile(),
  fixedAdapterId: z.string().default('')
    .description('Pin every request to this adapter, bypassing the router.').volatile(),
  fixedAdapterScale: z.number().default(1)
    .description('Effective scale when an adapter is pinned.').volatile(),
  thinking: z.union(['off', 'full']).default(DEFAULT_HARNESS.thinking)
    .description('full = agent-wire-think-v1.0 (prompt ends with "Assistant: <think"); off = agent-wire-v1.0.').volatile(),
  historyEmptyThink: z.boolean().default(DEFAULT_HARNESS.historyEmptyThink).volatile(),
  maxSteps: z.natural().default(DEFAULT_HARNESS.maxSteps).description('Tool calls per user turn before the forced closeout.').volatile(),
  maxConsecutiveFailures: z.natural().default(DEFAULT_HARNESS.maxConsecutiveFailures).volatile(),
  protocolRetries: z.natural().default(DEFAULT_HARNESS.protocolRetries).volatile(),
  blockedRetries: z.natural().default(DEFAULT_HARNESS.blockedRetries)
    .description('Rejected tool calls tolerated per request before an answer is forced; the router always uses 0.')
    .volatile(),
  decisionMaxTokens: z.natural().default(DEFAULT_HARNESS.decisionMaxTokens).volatile(),
  answerMaxTokens: z.natural().default(DEFAULT_HARNESS.answerMaxTokens).volatile(),
  sampling: z.object({
    temperature: z.number().default(DEFAULT_HARNESS.sampling.temperature),
    topK: z.natural().default(DEFAULT_HARNESS.sampling.topK),
    topP: z.number().default(DEFAULT_HARNESS.sampling.topP),
    presencePenalty: z.number().default(DEFAULT_HARNESS.sampling.presencePenalty),
    frequencyPenalty: z.number().default(DEFAULT_HARNESS.sampling.frequencyPenalty),
    penaltyDecay: z.number().default(DEFAULT_HARNESS.sampling.penaltyDecay),
  }).default(DEFAULT_HARNESS.sampling).description('Defaults are the agent-fast preset.').volatile(),
  taskContract: z.string().default('').description('Appended to the RWKV system prompt as "Task-specific contract".').volatile(),
  toolMode: z.union(['mapped', 'passthrough']).default('mapped').volatile(),
  toolNames: z.union(['dsh', 'trained']).default('dsh').volatile(),
  excludeTools: z.array(z.string()).default([]).volatile(),
  currentDate: z.boolean().default(true).volatile(),
  timeZone: z.string().default('').volatile(),
  loopGuard: z.boolean().default(true).description('Client-side repetition cut-off.').volatile(),
  outputRepairs: z.boolean().default(DEFAULT_HARNESS.outputRepairs).volatile(),
  guards: z.boolean().default(DEFAULT_HARNESS.guards).volatile(),
  duplicateGateMode: z.union(['epoch', 'bounded', 'adjacent', 'off']).default('bounded').volatile(),
  searchCallBudget: z.natural().default(DEFAULT_SEARCH_CALL_BUDGET)
    .description('web_search/web_fetch calls per user turn before search tools are withdrawn; 0 disables the cap.')
    .volatile(),
  answerOpenerMode: z.union(['default', 'zh-only', 'none']).default('zh-only').volatile(),
  fallbackSummary: z.boolean().default(false).volatile(),
  editMode: z.union(['tolerant', 'line-edit', 'literal']).default('tolerant').volatile(),
  historyMode: z.union(['auto-fold', 'full', 'relay', 'worklist']).default('auto-fold').volatile(),
  recordTraces: z.boolean().default(true)
    .description('Write routing and task traces next to each DSH session log.').volatile(),
  traceDir: z.string().default('').volatile(),
})

function settingsOf(config: Config): AdapterSettings {
  return {
    models: config.models.get(),
    catalogPath: config.catalogPath.get(),
    route: {
      everyMessage: config.routeEveryMessage.get(),
      onTopicShift: config.routeOnTopicShift.get(),
      topicShiftThreshold: config.topicShiftThreshold.get(),
      refreshEvery: config.refreshEveryMessages.get(),
    },
    routerMount: {
      ...config.routerStateId.get() ? { stateId: config.routerStateId.get() } : {},
      ...config.routerAdapterId.get() ? { adapterId: config.routerAdapterId.get() } : {},
    },
    ...config.fixedStateId.get() === '' && config.fixedAdapterId.get() === '' ? {} : {
      fixedMount: {
        ...config.fixedStateId.get() ? { stateId: config.fixedStateId.get() } : {},
        ...config.fixedAdapterId.get() ? { adapterId: config.fixedAdapterId.get() } : {},
        ...config.fixedAdapterId.get() ? { adapterScale: config.fixedAdapterScale.get() } : {},
      },
    },
    harness: {
      thinking: config.thinking.get(),
      historyEmptyThink: config.historyEmptyThink.get(),
      maxSteps: config.maxSteps.get(),
      maxConsecutiveFailures: config.maxConsecutiveFailures.get(),
      protocolRetries: config.protocolRetries.get(),
      blockedRetries: config.blockedRetries.get(),
      decisionMaxTokens: config.decisionMaxTokens.get(),
      answerMaxTokens: config.answerMaxTokens.get(),
      sampling: config.sampling.get(),
      outputRepairs: config.outputRepairs.get(),
      guards: config.guards.get(),
      duplicateGateMode: config.duplicateGateMode.get(),
      searchCallBudget: config.searchCallBudget.get(),
      answerOpenerMode: config.answerOpenerMode.get(),
      fallbackSummary: config.fallbackSummary.get(),
      ...config.taskContract.get() ? { taskContract: config.taskContract.get() } : {},
    },
    toolMode: config.toolMode.get(),
    toolNames: config.toolNames.get(),
    editMode: config.editMode.get(),
    excludeTools: config.excludeTools.get(),
    currentDate: config.currentDate.get(),
    ...config.timeZone.get() ? { timeZone: config.timeZone.get() } : {},
    loopGuard: config.loopGuard.get(),
    ...resolveHistoryModeConfig({ historyMode: config.historyMode.get() }),
    // Without this the adapter's `settings.traces` stayed undefined and every
    // trace call was a no-op: no rwkv-trace.jsonl was ever written, so a live
    // problem had no route/mount record to diagnose. Copied from the base plugin's
    // settings assembly, where the field was set.
    ...config.recordTraces.get() ? { traces: traceLocationOf(config) } : {},
    log: message => console.log(`[rwkv-mount] ${message}`),
  }
}

/** Where this plugin's trace lines go: the custom directory, or beside the DSH session logs. */
function traceLocationOf(config: Config): TraceLocation {
  return new TraceLocation(config.traceDir.get())
}

export function apply(ctx: Context, config: Config): void {
  const adapter = new RwkvMountAdapter(() => settingsOf(config))
  ctx.llm.registerAdapter(config.providers, adapter)
  const on = ctx.on as unknown as (
    event: string,
    listener: (request: unknown, response: unknown, next: () => Promise<void>) => Promise<void>,
  ) => () => void
  on.call(ctx, 'connection/request', async (request, response, next) => {
    const catalogSettings: CatalogRouteSettings = {
      catalogPath: () => config.catalogPath.get(),
      inventory: deployment => adapter.inventoryFor(deployment),
      available: () => adapter.capabilitySummary(),
    }
    if (await handleCatalogRoute(request as never, response as never, catalogSettings)) return
    if (await handleTraceRoute(request as never, response as never, {
      location: () => traceLocationOf(config),
      recording: () => config.recordTraces.get(),
    })) return
    await next()
  })
}
