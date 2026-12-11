// The DSH provider: one request = route, mount, run.
//
// Compared with dsh-rwkv-plugin's adapter, the only structural addition is the
// hop through `mountedStep`, which decides the request's state/adapter before
// the task runs. The session's mount choice lives here because DSH owns the
// session and re-sends the whole message list on every request; this process
// only remembers what it routed so it does not pay for a route on every step.

import { readFileSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  LlmAdapter,
  LlmError,
  type GenerateOptions,
  type LlmModelInfo,
  type LlmResolvedModelInfo,
  type StreamChunk,
  type ToolCallId,
} from '@deepseek-ai/dsh-llm'
import { BackendError, type Generator } from './backend/generator.ts'
import { LightningClient } from './backend/lightning.ts'
import { bareStep, decideStep, type GenerationTrace, type HarnessConfig } from './core/agent.ts'
import {
  CardError,
  findCard,
  parseCardFile,
  resolveCatalog,
  unavailableCards,
  type CapabilityCard,
  type ResolvedCard,
  type ServerInventory,
} from './core/cards.ts'
import { DEFAULT_ROUTE_POLICY, userWords, type RoutePolicy, type SessionMountState } from './core/dispatch.ts'
import { directiveMount, parseDirectives } from './core/directives.ts'
import type { EditMode } from './core/defaults.ts'
import { dshSystemSections } from './core/dsh-prompt.ts'
import { InventoryCache } from './core/inventory.ts'
import { mountedStep, withMount, type MountTrace } from './core/mounted-step.ts'
import { currentDateLine } from './core/prompt.ts'
import type { RelayOptions } from './core/relay.ts'
import { TODO_PLAN_TOOL } from './core/todo-state.ts'
import { buildCatalog, type ToolMode, type ToolNames } from './core/tools.ts'
import type { WorklistOptions } from './core/worklist.ts'
import { buildExcludedTools } from './core/history-mode.ts'
import { historyFromMessages, systemText } from './history.ts'
import { repairToolPaths, runtimeCwd } from './paths.ts'
import { RelayCardStore } from './relay-store.ts'
import { appendSessionTrace, TraceLocation, type TraceRecord } from './traces.ts'

/** Route model id that resolves to the first configured model. */
export const DEFAULT_MODEL_ID = 'default'

export interface ModelConfig {
  readonly id: string
  readonly name?: string
  readonly baseURL: string
  readonly model: string
  readonly apiKey?: string
  readonly headers?: Record<string, string>
  readonly contextWindow?: number
  /** Fallback mount when the catalog routes nothing. */
  readonly stateId?: string
  readonly adapterId?: string
  readonly thinking?: 'off' | 'full'
  readonly historyEmptyThink?: boolean
}

export interface RouteSettings {
  readonly everyMessage: boolean
  readonly onTopicShift: boolean
  readonly topicShiftThreshold: number
  readonly refreshEvery: number
}

export interface AdapterSettings {
  readonly models: readonly ModelConfig[]
  readonly catalogPath: string
  readonly route: RouteSettings
  /** Mount applied to the routing generation itself; usually empty. */
  readonly routerMount: { readonly stateId?: string; readonly adapterId?: string }
  /**
   * A mount applied to every request, bypassing the router. Empty means "route as
   * usual"; this is the "just always use this state/adapter" switch.
   */
  readonly fixedMount?: { readonly stateId?: string; readonly adapterId?: string; readonly adapterScale?: number }
  readonly harness: HarnessConfig
  readonly toolMode: ToolMode
  readonly toolNames: ToolNames
  readonly editMode?: EditMode
  readonly excludeTools: readonly string[]
  readonly currentDate?: boolean
  readonly timeZone?: string
  readonly loopGuard: boolean
  readonly traces?: TraceLocation
  readonly relay?: RelayOptions
  readonly worklist?: WorklistOptions
  readonly log?: (message: string) => void
}

function llmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error
  if (error instanceof BackendError) {
    return new LlmError(`rwkv-mount: ${error.message}`, error.code, error.status === undefined ? undefined : { status: error.status })
  }
  const message = error instanceof Error ? error.message : String(error)
  return new LlmError(`rwkv-mount: ${message || 'request failed'}`, 'PROVIDER_NETWORK_ERROR')
}

export interface CapabilitySummary {
  readonly path: string
  readonly cards: readonly { readonly id: string; readonly name: string; readonly ready: boolean; readonly reason?: string }[]
  /** Uploaded state ids on the server, for `@state:` directives. */
  readonly stateIds?: readonly string[]
  /** Registered adapter ids on the server, for `@adapter:` directives. */
  readonly adapterIds?: readonly string[]
  readonly error?: string
}

const MAX_CACHED_ENTRIES = 256

function setBounded<K, V>(map: Map<K, V>, key: K, value: V): void {
  map.delete(key)
  map.set(key, value)
  if (map.size > MAX_CACHED_ENTRIES) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
}

export class RwkvMountAdapter extends LlmAdapter {
  private readonly current: () => AdapterSettings
  private readonly clients = new Map<string, Generator>()
  private readonly inventories = new Map<string, InventoryCache>()
  /** Session id -> mount choice, so a follow-up message reuses it. */
  private readonly sessions = new Map<string, SessionMountState>()
  private readonly relayStore = new RelayCardStore()
  private catalogCache?: { readonly path: string; readonly mtimeMs: number; readonly cards: readonly CapabilityCard[]; readonly error?: string }

  constructor(settings: () => AdapterSettings) {
    super()
    this.current = settings
  }

  private get settings(): AdapterSettings {
    return this.current()
  }

  override providerInfo(provider: string) {
    return { id: provider, name: 'RWKV (mounted)' }
  }

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.settings.models.map(model => ({
      provider,
      id: model.id,
      name: model.name ?? model.id,
      description: `RWKV-Infer4CUDA · ${model.model} · capability routing`,
      inputModalities: ['text'] as const,
    })))
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const config = this.model(model)
    return Promise.resolve({
      provider,
      id: model,
      name: config.name ?? config.id,
      inputModalities: ['text'] as const,
      context: { contextWindow: config.contextWindow ?? 32768 },
      defaultMaxTokens: this.settings.harness.answerMaxTokens,
    })
  }

  private model(id: string): ModelConfig {
    const models = this.settings.models
    const config = id === DEFAULT_MODEL_ID && !models.some(model => model.id === id) ? models[0] : models.find(model => model.id === id)
    if (config === undefined) {
      throw new LlmError(`rwkv-mount: unknown model "${id}"; configured: ${this.settings.models.map(model => model.id).join(', ') || 'none'}`, 'MODEL_NOT_FOUND')
    }
    return config
  }

  client(config: ModelConfig): Generator {
    const key = JSON.stringify([config, this.settings.loopGuard])
    let client = this.clients.get(key)
    if (client !== undefined) return client
    client = new LightningClient({
      baseURL: config.baseURL,
      model: config.model,
      ...config.apiKey ? { password: config.apiKey } : {},
      ...config.stateId ? { stateId: config.stateId } : {},
      ...config.adapterId ? { adapterId: config.adapterId } : {},
      ...config.headers ? { headers: config.headers } : {},
      loopGuard: this.settings.loopGuard,
    })
    setBounded(this.clients, key, client)
    return client
  }

  /** The deployment's inventory, cached per base URL + auth credentials. */
  inventoryFor(deployment: { readonly baseURL: string; readonly apiKey?: string; readonly headers?: Record<string, string> }): InventoryCache {
    const key = JSON.stringify([deployment.baseURL, deployment.apiKey ?? '', deployment.headers ?? null])
    let cache = this.inventories.get(key)
    if (cache === undefined) {
      cache = new InventoryCache({
        baseURL: deployment.baseURL,
        ...deployment.apiKey ? { password: deployment.apiKey } : {},
        ...deployment.headers === undefined ? {} : { headers: deployment.headers },
      })
      setBounded(this.inventories, key, cache)
    }
    return cache
  }

  /**
   * The catalog file, re-read when the path or file mtime changes (and retried
   * after errors so fixing a broken JSON file takes effect without a restart).
   * A malformed catalog is reported, not thrown: DSH must still be able to list
   * the provider so the settings page can show what is wrong.
   */
  private catalog(): { readonly cards: readonly CapabilityCard[]; readonly error?: string } {
    const path = this.settings.catalogPath.trim()
    if (path === '') return { cards: [] }
    try {
      const mtimeMs = statSync(path).mtimeMs
      if (this.catalogCache?.path === path && this.catalogCache.error === undefined && this.catalogCache.mtimeMs === mtimeMs) {
        return this.catalogCache
      }
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      const cards = parseCardFile(parsed)
      this.catalogCache = { path, mtimeMs, cards }
      return this.catalogCache
    } catch (error) {
      const message = error instanceof CardError ? error.message : error instanceof Error ? error.message : String(error)
      this.settings.log?.(`catalog ${path}: ${message}`)
      return { cards: [], error: message }
    }
  }

  /** What the settings page shows: every card and whether it can be mounted now. */
  async capabilitySummary(): Promise<CapabilitySummary> {
    const path = this.settings.catalogPath.trim()
    const { cards, error } = this.catalog()
    const model = this.settings.models[0]
    let inventory: ServerInventory = { stateIds: [], adapterIds: [] }
    let inventoryError: string | undefined
    if (model !== undefined) {
      try {
        inventory = await this.inventoryFor(model).load()
      } catch (cause) {
        inventoryError = cause instanceof Error ? cause.message : String(cause)
      }
    }
    if (path === '' || error !== undefined) {
      return {
        path,
        cards: [],
        ...model === undefined ? {} : { stateIds: inventory.stateIds, adapterIds: inventory.adapterIds },
        ...error !== undefined ? { error } : inventoryError === undefined ? {} : { error: `server inventory: ${inventoryError}` },
      }
    }
    if (model === undefined) return { path, cards: cards.map(card => ({ id: card.id, name: card.name, ready: false, reason: 'no model configured' })) }
    const resolved = resolveCatalog(cards, inventory)
    const blocked = unavailableCards(resolved)
    return {
      path,
      cards: resolved.map(entry => ({
        id: entry.card.id,
        name: entry.card.name,
        ready: entry.status.kind === 'ready',
        ...entry.status.kind === 'ready' ? {} : { reason: blocked.find(item => item.id === entry.card.id)?.reason ?? 'unavailable' },
      })),
      // The ids a `@state:` / `@adapter:` directive may name, so the settings page
      // can offer them instead of making the user read `/v1/state/list` by hand.
      stateIds: inventory.stateIds,
      adapterIds: inventory.adapterIds,
      ...inventoryError === undefined ? {} : { error: `server inventory: ${inventoryError}` },
    }
  }

  /** Drops a session's mount so its next message routes again. */
  clearSession(sessionId: string): void {
    this.sessions.delete(sessionId)
  }

  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const config = this.model(options.model)
    if (options.stop !== undefined && options.stop.length > 0) {
      throw new LlmError('rwkv-mount: custom stop sequences are not supported; the harness owns the RWKV stops', 'UNSUPPORTED_OPTION')
    }
    const availableToolNames = (options.tools ?? []).map(tool => tool.name)
    // Active worklist mode asks the model to call `todo_plan`; if that tool is
    // not registered in this DSH profile, downgrade to passive folding so the
    // model is never nudged toward a nonexistent tool.
    const effectiveWorklist = this.settings.worklist === undefined
      ? undefined
      : this.settings.worklist.passive !== true && !availableToolNames.includes(TODO_PLAN_TOOL)
        ? { ...this.settings.worklist, passive: true, systemGuidance: false }
        : this.settings.worklist
    const harness: HarnessConfig = {
      ...this.settings.harness,
      ...config.thinking ? { thinking: config.thinking } : {},
      ...config.historyEmptyThink === undefined ? {} : { historyEmptyThink: config.historyEmptyThink },
      ...options.temperature === undefined ? {} : { sampling: { ...this.settings.harness.sampling, temperature: options.temperature } },
      ...options.maxTokens === undefined ? {} : {
        decisionMaxTokens: Math.min(this.settings.harness.decisionMaxTokens, options.maxTokens),
        answerMaxTokens: Math.min(this.settings.harness.answerMaxTokens, options.maxTokens),
      },
      ...this.settings.currentDate ? { dateLine: currentDateLine(Date.now(), this.settings.timeZone) } : {},
      ...this.settings.relay === undefined ? {} : { relay: this.settings.relay },
      ...effectiveWorklist === undefined ? {} : { worklist: effectiveWorklist },
    }
    const names = this.settings.toolNames
    const exclude = buildExcludedTools({
      excludeTools: this.settings.excludeTools,
      editMode: this.settings.editMode,
      worklist: effectiveWorklist,
      availableTools: availableToolNames,
    })
    const catalog = buildCatalog(options.tools ?? [], { mode: this.settings.toolMode, names, exclude })
    const history = historyFromMessages(options.messages, catalog, {
      includeDeveloper: false,
      names,
      dropTimeContext: this.settings.currentDate === true,
    })
    const systemHead = names === 'dsh' ? dshSystemSections(options.system ?? systemText(options.messages)) : undefined
    // Directives are stripped from the last actual user message (skipping DSH
    // runtime-context, time-context, and notice notes) before anything else
    // runs — both from the router task and from the history sent to the model.
    const lastUserIndex = lastUserHistoryIndex(history)
    const rawUserText = lastUserIndex >= 0 ? (history[lastUserIndex] as { readonly text: string }).text : ''
    const parsed = parseDirectives(userWords(rawUserText))
    const task = parsed.text
    if (lastUserIndex >= 0 && (parsed.directives.length > 0 || parsed.warnings.length > 0)) {
      const stripped = parseDirectives(rawUserText).text
      history[lastUserIndex] = { kind: 'user', text: stripped === '' ? task : stripped }
    }
    const messageDirective = directiveMount(parsed.directives)
    // Settings can pin a fixed mount for every request; a message directive
    // overrides it for one message.
    const fixed = this.settings.fixedMount
    const fixedSet = fixed !== undefined && Object.keys(fixed).length > 0
    const effectiveDirective = messageDirective
      ?? (fixedSet ? { none: false, ...fixed } : undefined)

    const queue: StreamChunk[] = []
    let wake: (() => void) | undefined
    const push = (chunk: StreamChunk) => {
      queue.push(chunk)
      wake?.()
    }
    let reasoningOpen = false
    let reasoning = ''
    let attempts = 0
    let mount: MountTrace | undefined
    const reasoningDelta = (text: string) => {
      if (!reasoningOpen) {
        push({ type: 'block-start', index: 0, blockType: 'reasoning' })
        reasoningOpen = true
      }
      reasoning += text
      push({ type: 'reasoning-delta', index: 0, text })
    }
    const sessionId = options.sessionId === undefined ? undefined : String(options.sessionId)
    const cwd = runtimeCwd(history)
    const location = this.settings.traces
    // Wall-clock start, so each trace line can carry its own duration; DSH's
    // trajectory draws request widths from exactly this.
    const startedAt = Date.now()
    const writeLine = (fields: Record<string, unknown>) => {
      appendSessionTrace(sessionId, location, { at: new Date().toISOString(), model: config.id, purpose: options.purpose, ...fields } as TraceRecord)
    }
    const writeTrace = (trace: GenerationTrace) => {
      writeLine({ ...trace })
    }
    const relayHooks = harness.relay !== undefined && sessionId !== undefined && location !== undefined
      ? {
        cards: this.relayStore.load(location, sessionId),
        save: (card: Parameters<RelayCardStore['append']>[2]) => this.relayStore.append(location, sessionId, card),
      }
      : undefined
    const cancelController = new AbortController()
    const requestSignal = options.signal === undefined
      ? cancelController.signal
      : AbortSignal.any([options.signal, cancelController.signal])

    let settled = false
    const work = (async () => {
      const { cards, error } = this.catalog()
      if (error !== undefined) {
        writeLine({ stage: 'step', decision: 'catalog-error', error })
      }
      // DSH reuses the session's model for its own bookkeeping — the session
      // title is the common one (`purpose: "session-title"`). Routing and
      // mounting those requests is wrong twice over: the request is not the
      // user's task, so a capability has nothing to do with it, and a mount that
      // reshapes output (an SVG adapter, say) turns the title into `<svg …>`.
      // Observed exactly that: a greeting's title came back as a 24×24 icon and
      // was rendered as the assistant's answer.
      //
      // Internal requests therefore run on the bare base model with no harness at
      // all: DSH's own system message already is the whole instruction, and
      // appending the action protocol under it made the model answer the protocol
      // instead — a session title came back as a `no_tool` call with the title
      // buried in `reason`.
      const purpose = typeof options.purpose === 'string' ? options.purpose : ''
      const internal = purpose !== '' && purpose !== 'chat' && purpose !== 'agent'
      if (internal) {
        writeLine({ stage: 'step', decision: 'internal-request', purpose })
        return bareStep({
          system: options.system ?? systemText(options.messages),
          history,
          config: harness,
          generator: withMount(this.client(config), {}),
          signal: requestSignal,
          ...sessionId === undefined ? {} : { sessionId },
          hooks: {
            ...harness.thinking === 'full' ? { reasoning: reasoningDelta } : {},
            trace: writeTrace,
          },
        })
      }
      // No catalog AND no fixed mount / message directive means no routing: run
      // on the model config's mount, which is also what the base plugin does.
      if (cards.length === 0 && effectiveDirective === undefined) {
        writeLine({ stage: 'step', decision: 'no-catalog', mount: 'configured default' })
        return decideStep({
          history,
          tools: catalog,
          config: harness,
          generator: this.client(config),
          ...systemHead === undefined ? {} : { systemHead },
          signal: requestSignal,
          ...sessionId === undefined ? {} : { sessionId },
          ...cwd === undefined ? {} : { cwd },
          ...relayHooks === undefined ? {} : { relay: relayHooks },
          hooks: {
            ...harness.thinking === 'full' ? { reasoning: reasoningDelta } : {},
            attempt: label => {
              if (attempts++ > 0 && reasoningOpen) reasoningDelta(`\n\n[harness: ${label}]\n\n`)
            },
            trace: writeTrace,
          },
        })
      }

      const inventory: ServerInventory = cards.length === 0
        ? { stateIds: [], adapterIds: [] }
        : await this.inventoryFor(config).load().catch(cause => {
          const message = cause instanceof Error ? cause.message : String(cause)
          this.settings.log?.(`inventory unavailable, routing on the catalog as written: ${message}`)
          // Fall back to trusting the catalog: a broken list call should not
          // silently disable every capability.
          return {
            stateIds: cards.flatMap(card => card.mount.stateId === undefined ? [] : [card.mount.stateId]),
            adapterIds: cards.flatMap(card => card.mount.adapterId === undefined ? [] : [card.mount.adapterId]),
          } satisfies ServerInventory
        })
      const policy: RoutePolicy = {
        always: this.settings.route.everyMessage,
        onTopicShift: this.settings.route.onTopicShift,
        topicShiftThreshold: this.settings.route.topicShiftThreshold,
        refreshEvery: this.settings.route.refreshEvery,
      }
      const state = sessionId === undefined ? {} : this.sessions.get(sessionId) ?? {}
      const result = await mountedStep({
        history,
        task,
        tools: catalog,
        config: harness,
        generator: this.client(config),
        cards,
        inventory,
        sessionState: state,
        policy,
        ...sessionId === undefined ? {} : { sessionId },
        ...cwd === undefined ? {} : { cwd },
        signal: requestSignal,
        ...systemHead === undefined ? {} : { systemHead },
        ...relayHooks === undefined ? {} : { relay: relayHooks },
        // A message directive wins over the settings-level fixed mount; both win
        // over the router. The fixed mount is the "just always use this" switch,
        // the directive is the per-message override.
        ...effectiveDirective === undefined ? {} : { directive: effectiveDirective },
        ...this.settings.routerMount === undefined ? {} : { routerMount: this.settings.routerMount },
        onMountDecided: decided => {
          mount = decided
        },
        onRouteTrace: trace => writeLine({ ...trace, stage: 'route' }),
        hooks: {
          ...harness.thinking === 'full' ? { reasoning: reasoningDelta } : {},
          attempt: label => {
            if (attempts++ > 0 && reasoningOpen) reasoningDelta(`\n\n[harness: ${label}]\n\n`)
          },
          trace: writeTrace,
        },
      })
      mount = result.mount
      if (sessionId !== undefined) setBounded(this.sessions, sessionId, result.sessionState)
      writeLine({ stage: 'mount', mount: result.mount })
      if (result.mount.cardId !== '' && result.mount.stateId === undefined && result.mount.adapterId === undefined) {
        this.settings.log?.(`card ${result.mount.cardId} resolved to an empty mount`)
      }
      return result
    })().finally(() => {
      settled = true
      wake?.()
    })
    work.catch(() => {})

    try {
      while (!settled || queue.length > 0) {
        if (queue.length === 0) {
          await new Promise<void>(resolve => {
            wake = resolve
          })
          wake = undefined
          continue
        }
        yield queue.shift()!
      }
    } finally {
      if (!settled) cancelController.abort()
    }

    let step
    try {
      step = await work
    } catch (error) {
      if (reasoningOpen) yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: reasoning } }
      if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'rwkv-mount: request aborted', code: 'ABORTED' } } }
        return
      }
      const failedMount = mount
      if (failedMount?.stateId !== undefined || failedMount?.adapterId !== undefined) {
        // A mount that failed to load is worth re-verifying next turn.
        this.inventoryFor(config).invalidate()
      }
      throw llmError(error)
    }
    let index = 0
    if (reasoningOpen) {
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: reasoning } }
      index = 1
    }
    const { decision } = step
    const repairs = decision.type === 'tool' ? [...decision.repairs] : []
    if (decision.type === 'final') {
      yield { type: 'block-start', index, blockType: 'text' }
      yield { type: 'text-delta', index, text: decision.text }
      yield { type: 'block-end', index, block: { type: 'text', text: decision.text } }
    } else {
      const id = brandString<ToolCallId>(`call_${randomUUID().replace(/-/g, '').slice(0, 24)}`)
      const dshArgs = decision.tool.toDsh(decision.args)
      const pathed = harness.outputRepairs ? repairToolPaths(decision.tool.dshName, dshArgs, cwd) : dshArgs
      if (pathed !== dshArgs) repairs.push('path_repaired')
      yield { type: 'block-start', index, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index, id, name: decision.tool.dshName, argumentsDelta: JSON.stringify(pathed) }
      yield { type: 'block-end', index, block: { type: 'tool-call', id, name: decision.tool.dshName, arguments: JSON.stringify(pathed) } }
    }
    writeLine({
      stage: 'step',
      decision: decision.type === 'tool' ? `tool ${decision.tool.dshName}` : `final ${decision.via}`,
      repairs,
      mount: mount?.cardId === undefined || mount.cardId === '' ? 'none' : mount.cardId,
      generations: step.generations,
      attempts,
      // Token counts and wall time feed the trace tab's top bar, which draws each
      // request's share of the session the way DSH's own trajectory does.
      promptTokens: step.promptTokens,
      completionTokens: step.completionTokens,
      totalTokens: step.promptTokens + step.completionTokens,
      durationMs: Date.now() - startedAt,
    })
    yield {
      type: 'usage',
      usage: {
        inputTokens: step.promptTokens,
        outputTokens: step.completionTokens,
        totalTokens: step.promptTokens + step.completionTokens,
      },
    }
    yield { type: 'finish', reason: decision.type === 'tool' ? { kind: 'tool-calls' } : { kind: 'stop' } }
  }
}

/** Index of the last real user message in the converted history (skips DSH notes). */
function lastUserHistoryIndex(history: readonly { readonly kind: string; readonly text?: string }[]): number {
  for (let index = history.length - 1; index >= 0; index--) {
    const item = history[index]!
    if (item.kind !== 'user') continue
    if (userWords(item.text ?? '') !== '') return index
  }
  return -1
}

export { findCard, DEFAULT_ROUTE_POLICY }
