// Grouping a session's flat trace records into the rows the RVWK tab draws.
//
// Pure module: no React, no host imports, so the shapes below are testable
// against a real trace file without mounting a component.
//
// A trace file is one line per event, in order. Two facts about it are not
// obvious from the stream and both used to render wrongly:
//
//  1. A `step` record carries only accounting — tokens, duration, the decision
//     name. Its text lives in the `decision` record immediately before it. The
//     view used to read `output` off the step, so every answer row showed
//     "（空输出）" while the reply sat one line earlier in the same file.
//
//  2. One DSH request can emit several `step` records. `catalog-error`,
//     `no-catalog` and `internal-request` are written as the request takes an
//     early branch, and only the last step closes it. Counting each as a request
//     split a single turn into three rows: a greeting showed as
//     "#1 作答（空输出）", "#2 内部", "#3 作答（空输出）" for one exchange.

import type { TraceRecord } from '../trace-stats.ts'

export type RowKind = 'route' | 'mount' | 'answer' | 'internal'

export interface Row {
  readonly kind: RowKind
  readonly record: TraceRecord
  /** DSH request ordinal, so consecutive rows of one request group together. */
  readonly request: number
  /** Token weight for the top bar; only the row that closed the request carries it. */
  readonly tokens: number
}

/** Step records written on an early branch instead of closing a request. */
function isDiagnosticStep(record: TraceRecord): boolean {
  return record.stage === 'step'
    && (record.decision === 'catalog-error'
      || record.decision === 'no-catalog'
      || record.decision === 'internal-request')
}

/**
 * A diagnostic that is worth a row of its own: it carries text the user needs.
 * `no-catalog` and `internal-request` are routing markers with no content — the
 * request they belong to closes with a real step right after, so showing them
 * would double every turn.
 */
function isReportableDiagnostic(record: TraceRecord): boolean {
  return record.stage === 'step'
    && record.decision === 'catalog-error'
    && (record.error ?? '') !== ''
}

function purposeKey(record: TraceRecord): string {
  return record.purpose === undefined || record.purpose === '' || record.purpose === 'chat' || record.purpose === 'agent'
    ? ''
    : record.purpose
}

function mergeRepairs(stepRepairs: readonly string[] | undefined, genRepairs: readonly string[] | undefined): readonly string[] | undefined {
  if (stepRepairs === undefined && genRepairs === undefined) return undefined
  const merged = [...new Set([...(genRepairs ?? []), ...(stepRepairs ?? [])])]
  return merged
}

export function rowsOf(records: readonly TraceRecord[]): Row[] {
  const rows: Row[] = []
  let request = 0
  /**
   * Pending generation per request purpose (`""` for user turns, e.g.
   * `"session-title"` for background title requests) so interleaved concurrent
   * requests never cross-attach prompts or outputs.
   */
  const pendingByPurpose = new Map<string, TraceRecord>()

  const closeRow = (record: TraceRecord, pending: TraceRecord | undefined): TraceRecord => {
    if (pending === undefined) return record
    const repairs = mergeRepairs(record.repairs, pending.repairs)
    return {
      ...record,
      ...pending.output === undefined ? {} : { output: pending.output },
      ...pending.prompt === undefined ? {} : { prompt: pending.prompt },
      ...pending.finish === undefined ? {} : { finish: pending.finish },
      ...pending.action === undefined ? {} : { action: pending.action },
      ...pending.outcome === undefined ? {} : { outcome: pending.outcome },
      ...repairs === undefined ? {} : { repairs },
      ...pending.stop === undefined ? {} : { stop: pending.stop },
    }
  }

  for (const record of records) {
    const key = purposeKey(record)
    if (isReportableDiagnostic(record)) {
      rows.push({
        kind: key === '' ? 'answer' : 'internal',
        record,
        request,
        tokens: 0,
      })
      pendingByPurpose.delete(key)
      request++
      continue
    }
    if (record.stage === 'step' && !isDiagnosticStep(record)) {
      const kind: RowKind = key === '' ? 'answer' : 'internal'
      const pending = pendingByPurpose.get(key)
      rows.push({ kind, record: closeRow(record, pending), request, tokens: record.totalTokens ?? 0 })
      pendingByPurpose.delete(key)
      request++
      continue
    }
    if (isDiagnosticStep(record)) {
      // `no-catalog` / `internal-request` mark which branch the request took.
      // They carry no text, and the step that closes the request follows them —
      // sometimes interleaved with another request's records (the session title
      // runs alongside the user's turn). A row here would land in the wrong place
      // in the sequence and double every turn, so they stay out.
      continue
    }
    if (record.stage === 'route') {
      rows.push({ kind: 'route', record, request, tokens: 0 })
      continue
    }
    if (record.stage === 'mount') {
      rows.push({ kind: 'mount', record, request, tokens: 0 })
      continue
    }
    // A generation: replace the pending generation for this purpose whenever it
    // carries output or a prompt so a newer empty generation never inherits an
    // older generation's stale output.
    if (record.output !== undefined || record.prompt !== undefined) {
      pendingByPurpose.set(key, record)
    }
  }
  return rows
}
