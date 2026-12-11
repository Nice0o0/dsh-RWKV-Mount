// The authenticated /api bridge route the settings page uses to show the
// catalog and whether each card can actually be mounted right now.
//
// The browser cannot reach the inference server (different origin, often a
// Tailscale address), so the Host relays the inventory call. Routing the
// request through the same waterfall as every other DSH API call means the
// usual cookie and origin checks still apply.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { CapabilitySummary } from './adapter.ts'
import { sessionRecords, type TraceLocation } from './traces.ts'

export const CATALOG_ROUTE = '/api/rwkv-mount/catalog'

export interface CatalogRouteSettings {
  readonly available: () => Promise<CapabilitySummary>
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(body))
}

/** Serves the catalog summary; returns false for any other path. */
export async function handleCatalogRoute(
  request: IncomingMessage,
  response: ServerResponse,
  settings: CatalogRouteSettings,
): Promise<boolean> {
  let url: URL
  try {
    url = new URL(request.url ?? '/', 'http://host')
  } catch {
    return false
  }
  if (url.pathname !== CATALOG_ROUTE) return false
  if (request.method !== 'GET') {
    send(response, 405, { error: 'method not allowed' })
    return true
  }
  try {
    send(response, 200, await settings.available())
  } catch (error) {
    send(response, 502, { error: error instanceof Error ? error.message : String(error) })
  }
  return true
}

export const TRACES_ROUTE = '/api/rwkv-mount/traces'

export interface TraceRouteSettings {
  /** Where the trace files live. */
  readonly location: () => TraceLocation
  /** Whether new traces are also written to disk (they are kept in memory either way). */
  readonly recording: () => boolean
}

/**
 * Serves one session's trace records for the conversation's RWKV tab:
 *   GET /api/rwkv-mount/traces/<session>
 *
 * Records arrive in order, so the tab can render routing → mount → step per
 * request. Prompts are included: the tab exists to show the bytes the model
 * actually received, which is the one thing DSH's own trajectory cannot show.
 */
export async function handleTraceRoute(
  request: IncomingMessage,
  response: ServerResponse,
  settings: TraceRouteSettings,
): Promise<boolean> {
  let url: URL
  try {
    url = new URL(request.url ?? '/', 'http://host')
  } catch {
    return false
  }
  if (url.pathname !== TRACES_ROUTE && !url.pathname.startsWith(`${TRACES_ROUTE}/`)) return false
  if (request.method !== 'GET') {
    send(response, 405, { error: 'method not allowed' })
    return true
  }
  let session: string
  try {
    session = decodeURIComponent(url.pathname.slice(TRACES_ROUTE.length + 1))
  } catch {
    send(response, 400, { error: 'malformed session id' })
    return true
  }
  if (session === '') {
    send(response, 400, { error: 'session id required' })
    return true
  }
  try {
    const location = settings.location()
    const records = sessionRecords(location, session)
    send(response, 200, { session, records, recording: settings.recording(), dir: location.describe() })
  } catch (error) {
    send(response, 500, { error: error instanceof Error ? error.message : String(error) })
  }
  return true
}
