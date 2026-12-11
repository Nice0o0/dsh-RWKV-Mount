// Server inventory: which state ids and adapter ids a rwkv_lightning_cuda
// deployment currently has, so catalog cards can be verified before the router
// is ever offered them.
//
// Both endpoints are cheap list calls. States live in a process-local temp
// directory and vanish on restart; adapters are registrations that also vanish
// on restart unless re-registered. So the inventory is re-read on a short TTL
// and after any mount failure, and a card that points at a vanished id stops
// being offered instead of failing at generation time.

import { BackendError, v1Root } from '../backend/generator.ts'
import type { ServerInventory } from './cards.ts'

export interface InventoryOptions {
  readonly baseURL: string
  readonly password?: string
  readonly headers?: Readonly<Record<string, string>>
  /** Milliseconds a cached inventory stays valid; 0 disables caching. */
  readonly ttlMs?: number
  /** Injected for tests. */
  readonly now?: () => number
}

const DEFAULT_TTL_MS = 30_000

export interface StateEntry {
  readonly state_id: string
  readonly original_filename?: string
  readonly size_bytes?: number
  readonly layers?: number
  readonly heads?: number
  readonly head_size?: number
  readonly created_ms?: number
}

export interface AdapterEntry {
  readonly id: string
  readonly version?: string
  /** MiSS/NoRA package manifest: method, rank, scale, targets, base fingerprint. */
  readonly manifest?: Readonly<Record<string, unknown>>
}

function authHeaders(password: string | undefined, extra: Readonly<Record<string, string>> | undefined): Record<string, string> {
  return {
    accept: 'application/json',
    ...password ? { authorization: `Bearer ${password}` } : {},
    ...extra,
  }
}

async function readJson(response: Response, what: string, password: string | undefined): Promise<unknown> {
  if (response.status === 404 || response.status === 405) {
    throw new BackendError(`${what} route is missing (HTTP ${response.status}); the deployment predates it`, `${what.toUpperCase()}_UNSUPPORTED`, response.status)
  }
  if (!response.ok) {
    let body = ''
    try {
      // Redact the password before truncating so a secret straddling the slice
      // boundary cannot leak unredacted.
      const raw = await response.text()
      const redacted = password ? raw.split(password).join('[REDACTED]') : raw
      body = redacted.slice(0, 300)
    } catch {
      // The status alone still identifies the failure.
    }
    throw new BackendError(`${what} failed: HTTP ${response.status}${body === '' ? '' : `: ${body}`}`, 'PROVIDER_HTTP_ERROR', response.status)
  }
  return response.json()
}

/** Uploaded initial states, newest first. */
export async function listStates(options: InventoryOptions): Promise<StateEntry[]> {
  const response = await fetch(`${v1Root(options.baseURL)}/state/list`, {
    headers: authHeaders(options.password, options.headers),
    signal: AbortSignal.timeout(10_000),
  })
  const body = await readJson(response, 'state/list', options.password) as { data?: StateEntry[] }
  return (body.data ?? []).filter(entry => typeof entry.state_id === 'string' && entry.state_id !== '')
}

/** Registered adapters (every content version; ids may repeat). */
export async function listAdapters(options: InventoryOptions): Promise<AdapterEntry[]> {
  const response = await fetch(`${v1Root(options.baseURL)}/adapters`, {
    headers: authHeaders(options.password, options.headers),
    signal: AbortSignal.timeout(10_000),
  })
  const body = await readJson(response, 'adapters', options.password) as { data?: AdapterEntry[] }
  return (body.data ?? []).filter(entry => typeof entry.id === 'string' && entry.id !== '')
}

/** Cached inventory for one deployment. */
export class InventoryCache {
  private readonly options: InventoryOptions
  private cached?: { readonly inventory: ServerInventory; readonly at: number }
  private inflight?: Promise<ServerInventory>

  constructor(options: InventoryOptions) {
    this.options = options
  }

  private get now(): number {
    return (this.options.now ?? Date.now)()
  }

  /** Last known inventory without a network call; empty before the first load. */
  peek(): ServerInventory {
    return this.cached?.inventory ?? { stateIds: [], adapterIds: [] }
  }

  /**
   * The inventory, from cache when still fresh. Concurrent callers share one
   * fetch so a burst of requests cannot fan out into a burst of list calls.
   */
  async load(force = false): Promise<ServerInventory> {
    const ttl = this.options.ttlMs ?? DEFAULT_TTL_MS
    if (!force && this.cached !== undefined && this.now - this.cached.at < ttl) return this.cached.inventory
    this.inflight ??= this.fetchInventory().finally(() => {
      this.inflight = undefined
    })
    return this.inflight
  }

  /** Drops the cache so the next `load()` refetches, e.g. after a mount failed. */
  invalidate(): void {
    this.cached = undefined
  }

  private async fetchInventory(): Promise<ServerInventory> {
    const [statesResult, adaptersResult] = await Promise.allSettled([
      listStates(this.options),
      listAdapters(this.options),
    ])
    const isUnsupported = (reason: unknown) => reason instanceof BackendError && reason.code.endsWith('_UNSUPPORTED')
    if (statesResult.status === 'rejected' && adaptersResult.status === 'rejected') {
      throw statesResult.reason
    }
    if (statesResult.status === 'rejected' && !isUnsupported(statesResult.reason)) throw statesResult.reason
    if (adaptersResult.status === 'rejected' && !isUnsupported(adaptersResult.reason)) throw adaptersResult.reason
    const states = statesResult.status === 'fulfilled' ? statesResult.value : []
    const adapters = adaptersResult.status === 'fulfilled' ? adaptersResult.value : []
    const inventory: ServerInventory = {
      stateIds: [...new Set(states.map(entry => entry.state_id))],
      adapterIds: [...new Set(adapters.map(entry => entry.id))],
    }
    this.cached = { inventory, at: this.now }
    return inventory
  }
}
