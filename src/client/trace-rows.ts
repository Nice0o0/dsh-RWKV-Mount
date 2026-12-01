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

export function rowsOf(records: readonly TraceRecord[]): Row[] {
  const rows: Row[] = []
  let request = 0
  /**
   * The generation that belongs to the request being closed: its text, the exact
   * bytes the model received, and how it ended. A `step` record has none of this
   * — it is accounting — so the closing row borrows it from here.
   */
  let pending: TraceRecord | undefined

  const closeRow = (record: TraceRecord, tokens: number): TraceRecord =>
    pending === undefined
      ? record
      : {
        ...record,
        ...pending.output === undefined ? {} : { output: pending.output },
        ...pending.prompt === undefined ? {} : { prompt: pending.prompt },
        ...pending.finish === undefined ? {} : { finish: pending.finish },
        ...pending.action === undefined ? {} : { action: pending.action },
        ...pending.outcome === undefined ? {} : { outcome: pending.outcome },
        ...pending.repairs === undefined ? {} : { repairs: pending.repairs },
        ...pending.stop === undefined ? {} : { stop: pending.stop },
      }

  for (const record of records) {
    if (isReportableDiagnostic(record)) {
      rows.push({
        kind: record.purpose === undefined ? 'answer' : 'internal',
        record,
        request,
        tokens: 0,
      })
      pending = undefined
      request++
      continue
    }
    if (record.stage === 'step' && !isDiagnosticStep(record)) {
      const kind: RowKind = record.purpose === undefined ? 'answer' : 'internal'
      rows.push({ kind, record: closeRow(record, record.totalTokens ?? 0), request, tokens: record.totalTokens ?? 0 })
      pending = undefined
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
    // A generation: it carries the text of the request being closed, and the
    // exact bytes the model was given.
    if (record.output !== undefined && record.output !== '') pending = record
    else if (record.prompt !== undefined && pending === undefined) pending = record
    else if (record.prompt !== undefined && pending !== undefined) pending = { ...pending, prompt: record.prompt }
  }
  return rows
}
