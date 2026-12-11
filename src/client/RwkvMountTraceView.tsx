// The "RWKV Mount" tab in the conversation view, laid out like DSH's own
// Trajectory: a stacked bar at the top showing each request's share of the
// session, a ledger of rows below it, and an inspector that opens on click.
//
// What it shows that DSH cannot: the routing generation (which capability the
// base model picked and why), the resolved `state_id`/`adapter_id`, and the exact
// prompt bytes the mounted model received. Reading the raw JSONL was the only way
// to see any of that, which is why this tab exists.
//
// The bar is drawn from the trace's own token counts, so it reflects the model's
// work rather than DSH's; widths are proportional to `totalTokens` per request.

import { useEffect, useMemo, useState } from 'react'
import type { TraceRecord } from '../trace-stats.ts'
import { rowsOf, type Row, type RowKind } from './trace-rows.ts'

const TRACES_ROUTE = '/api/rwkv-mount/traces'
const POLL_MS = 2000

type Tone = 'clean' | 'touched' | 'error' | 'neutral'

interface MountInfo {
  readonly cardId?: string
  readonly trigger?: string
  readonly reason?: string
  readonly via?: string
  readonly stateId?: string
  readonly adapterId?: string
  readonly adapterScale?: number
  readonly repairs?: readonly string[]
  readonly generations?: number
}

interface TraceBody {
  readonly session: string
  readonly records: readonly TraceRecord[]
  readonly recording?: boolean
  readonly dir?: string
}

const KIND_TAG: Record<RowKind, string> = {
  route: '路由',
  mount: '挂载',
  answer: '作答',
  internal: '内部',
}

const TRIGGER_LABEL: Record<string, string> = {
  first: '首条消息',
  cleared: '已清空挂载',
  directive: '用户指定',
  explicit: '明确要求切换',
  'topic-shift': '换话题',
  'mount-unavailable': '挂载失效',
  filler: '纯应答，跳过',
  retry: '重试',
  keep: '沿用上次',
}

function mountOf(record: TraceRecord): MountInfo {
  return typeof record.mount === 'object' && record.mount !== null ? record.mount as MountInfo : {}
}

/** The part of an output after a leading think block. */
function afterThink(output: string): string {
  const text = output.trimStart()
  if (!text.startsWith('<think')) return text
  const end = text.indexOf('</think>')
  return end < 0 ? '' : text.slice(end + '</think>'.length).trim()
}

function thinkOf(output: string): string {
  const text = output.trimStart()
  if (!text.startsWith('<think')) return ''
  const openEnd = text.indexOf('>')
  if (openEnd < 0) return ''
  const end = text.indexOf('</think>', openEnd + 1)
  return text.slice(openEnd + 1, end < 0 ? undefined : end).trim()
}

function toneOf(row: Row): Tone {
  if (row.kind === 'internal') return 'neutral'
  if (row.kind === 'mount') {
    const mount = mountOf(row.record)
    const active = (mount.cardId !== undefined && mount.cardId !== '')
      || mount.stateId !== undefined
      || mount.adapterId !== undefined
    return active ? 'clean' : 'neutral'
  }
  if (row.kind === 'route') {
    if (row.record.outcome === 'run') return 'clean'
    if (row.record.outcome === 'final') return 'neutral'
    return 'error'
  }
  const decision = row.record.decision ?? ''
  if (decision === 'catalog-error' || row.record.error !== undefined) return 'error'
  const repaired = (row.record.repairs ?? []).length > 0 || (row.record.attempts ?? 1) > 1
  if (repaired) return 'touched'
  if (decision.startsWith('tool ') || decision === 'final model' || decision === 'final exit' || decision === 'final bare') {
    return 'clean'
  }
  return 'touched'
}

/** One-line preview: the mount summary, the routing call, or the answer text. */
function previewOf(row: Row): string {
  const record = row.record
  if (row.kind === 'mount') {
    const mount = mountOf(record)
    const parts: string[] = []
    if (mount.cardId !== undefined && mount.cardId !== '') parts.push(mount.cardId)
    if (mount.stateId !== undefined) {
      parts.push(`state ${mount.stateId.length > 12 ? `${mount.stateId.slice(0, 12)}…` : mount.stateId}`)
    }
    if (mount.adapterId !== undefined) parts.push(`adapter ${mount.adapterId}${mount.adapterScale === undefined ? '' : `@${mount.adapterScale}`}`)
    if (mount.trigger !== undefined) parts.push(TRIGGER_LABEL[mount.trigger] ?? mount.trigger)
    return parts.length === 0 ? '未挂载，走裸基模' : parts.join(' · ')
  }
  if (row.kind === 'internal') {
    const output = (record.output ?? '').replace(/\s+/g, ' ').trim()
    return output === '' ? `(${record.purpose ?? '内部请求'})` : output.slice(0, 200)
  }
  const action = afterThink(record.output ?? '')
  const call = /<tool_calls?>\s*([\s\S]*)/.exec(action)
  if (call !== null) {
    let payload = call[1]!.replace(/<\/tool_calls?>\s*$/, '').trim()
    try {
      const parsed = JSON.parse(payload) as { arguments?: unknown }
      payload = JSON.stringify(parsed.arguments ?? parsed)
    } catch {
      // Unparseable call: show it as written.
    }
    return payload.replace(/\s+/g, ' ').slice(0, 220)
  }
  const text = action || thinkOf(record.output ?? '')
  return text.replace(/\s+/g, ' ').slice(0, 220) || '（空输出）'
}

function timeOf(at: string | undefined): string {
  if (at === undefined) return ''
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('zh-CN', { hour12: false })
}

/**
 * The top bar: one segment per request, width proportional to its token count,
 * coloured by whether it mounted a capability. Clicking a segment selects that
 * request's closing row.
 */
function TokenBar(props: {
  rows: readonly Row[]
  selectedRequest: number | undefined
  onPick: (request: number) => void
}) {
  const segments = useMemo(() => {
    const closing = props.rows.filter(row => row.kind === 'answer' || row.kind === 'internal')
    // A request with no reported tokens still deserves a visible sliver.
    const weights = closing.map(row => Math.max(row.tokens, 1))
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
    return closing.map((row, index) => ({ row, percent: (weights[index]! / total) * 100 }))
  }, [props.rows])
  const totalTokens = props.rows.reduce((sum, row) => sum + row.tokens, 0)
  if (segments.length === 0) return null
  return (
    <div className="rl-axes">
      <div className="rl-axis-row">
        <span className="rl-axis-label">请求</span>
        <span className="rl-bar">
          {segments.map(({ row, percent }) => {
            const tone = toneOf(row)
            const title = `请求 #${row.request + 1} · ${row.tokens > 0 ? `${row.tokens.toLocaleString()} token` : '未记录 token'}`
              + `${row.record.durationMs === undefined ? '' : ` · ${(row.record.durationMs / 1000).toFixed(1)}s`}`
            return (
              <button
                key={`${row.request}-${row.kind}`}
                type="button"
                className={`rl-bar-seg rl-bar-${tone}${props.selectedRequest === row.request ? ' rl-bar-active' : ''}`}
                style={{ flexGrow: percent }}
                title={title}
                onClick={() => props.onPick(row.request)}
              />
            )
          })}
        </span>
      </div>
      <div className="rl-axis-row rl-axis-meta">
        <span className="rl-axis-label">模型</span>
        <span className="rl-axis-value">{props.rows.at(-1)?.record.model ?? '—'}</span>
      </div>
      <div className="rl-axis-row rl-axis-meta">
        <span className="rl-axis-label">总计</span>
        <span className="rl-axis-value">{totalTokens > 0 ? `${totalTokens.toLocaleString()} token 总计` : '尚未记录 token'}</span>
      </div>
    </div>
  )
}

/** The inspector: the bytes behind the selected row. */
function Inspector(props: { row: Row; onClose: () => void }) {
  const row = props.row
  const record = row.record
  const mount = mountOf(record)
  const output = record.output ?? ''
  const think = thinkOf(output)
  const answer = afterThink(output)
  const repairs = mount.repairs ?? record.repairs ?? []
  return (
    <aside className="rl-inspector" aria-label="请求详情">
      <div className="rl-inspector-head">
        <span className={`rl-tag rl-tone-${toneOf(row)}`}>{KIND_TAG[row.kind]}</span>
        <span className="rl-inspector-title">请求 #{row.request + 1}{record.decision === undefined ? '' : ` · ${record.decision}`}</span>
        <button type="button" className="rl-icon" aria-label="关闭" onClick={props.onClose}>×</button>
      </div>
      <div className="rl-inspector-body">
        <div className="rl-kv">
          <span className="rl-kv-key">模型</span><span className="rl-kv-value">{record.model ?? '—'}</span>
          {record.purpose !== undefined ? <><span className="rl-kv-key">用途</span><span className="rl-kv-value">{record.purpose}</span></> : null}
          {record.finish !== undefined ? <><span className="rl-kv-key">结束</span><span className="rl-kv-value">{record.finish}</span></> : null}
          {mount.cardId !== undefined ? <><span className="rl-kv-key">能力</span><span className="rl-kv-value">{mount.cardId === '' ? '无' : mount.cardId}</span></> : null}
          {mount.stateId !== undefined ? <><span className="rl-kv-key">state</span><span className="rl-kv-value">{mount.stateId}</span></> : null}
          {mount.adapterId !== undefined ? <><span className="rl-kv-key">adapter</span><span className="rl-kv-value">{mount.adapterId}{mount.adapterScale === undefined ? '' : ` @ ${mount.adapterScale}`}</span></> : null}
          {mount.trigger !== undefined ? <><span className="rl-kv-key">触发</span><span className="rl-kv-value">{TRIGGER_LABEL[mount.trigger] ?? mount.trigger}</span></> : null}
          {mount.via !== undefined ? <><span className="rl-kv-key">方式</span><span className="rl-kv-value">{mount.via}</span></> : null}
          {record.generations !== undefined ? <><span className="rl-kv-key">生成</span><span className="rl-kv-value">{record.generations} 次</span></> : null}
          {record.attempts !== undefined ? <><span className="rl-kv-key">重试</span><span className="rl-kv-value">{record.attempts}</span></> : null}
          {record.totalTokens !== undefined ? <><span className="rl-kv-key">token</span><span className="rl-kv-value">{record.promptTokens ?? 0} 入 / {record.completionTokens ?? 0} 出</span></> : null}
          {record.durationMs !== undefined ? <><span className="rl-kv-key">时长</span><span className="rl-kv-value">{(record.durationMs / 1000).toFixed(1)}s</span></> : null}
          <span className="rl-kv-key">时间</span><span className="rl-kv-value">{timeOf(record.at)}</span>
        </div>
        {mount.reason !== undefined && mount.reason !== '' ? (
          <>
            <p className="rl-section-title">路由理由</p>
            <p className="rl-prose">{mount.reason}</p>
          </>
        ) : null}
        {repairs.length > 0 ? (
          <>
            <p className="rl-section-title">修复</p>
            <p className="rl-prose">{repairs.join(', ')}</p>
          </>
        ) : null}
        {record.error !== undefined ? <p className="rl-notice rwkv-error">{record.error}</p> : null}
        {think !== '' ? (
          <>
            <p className="rl-section-title">思考</p>
            <pre className="rl-pre">{think}</pre>
          </>
        ) : null}
        {answer !== '' ? (
          <>
            <p className="rl-section-title">输出</p>
            <pre className="rl-pre">{answer}</pre>
          </>
        ) : null}
        {record.prompt !== undefined ? (
          <>
            <p className="rl-section-title">实际提示词（模型收到的字节）</p>
            <pre className="rl-pre">{record.prompt}</pre>
          </>
        ) : null}
      </div>
    </aside>
  )
}

export function RwkvMountTraceView(props: { session: string }) {
  const [body, setBody] = useState<TraceBody | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [onlyTouched, setOnlyTouched] = useState(false)

  useEffect(() => {
    setBody(undefined)
    setError(undefined)
    setSelected(undefined)
    setOnlyTouched(false)
    if (props.session.trim() === '') return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let first = true
    const load = async () => {
      // The first load always runs; polling pauses while the panel is hidden.
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible'
      if (first || visible) {
        first = false
        controller = new AbortController()
        try {
          const response = await fetch(`${TRACES_ROUTE}/${encodeURIComponent(props.session)}`, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
          let payload: (TraceBody & { error?: string }) | undefined
          try {
            payload = await response.json() as TraceBody & { error?: string }
          } catch {
            // Non-JSON error page.
          }
          if (stopped) return
          if (!response.ok || payload === undefined || payload.error !== undefined) {
            setError(payload?.error ?? `HTTP ${response.status}`)
          } else {
            setBody(payload)
            setError(undefined)
          }
        } catch (cause) {
          if (!stopped && !controller.signal.aborted) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        }
      }
      if (!stopped) timer = setTimeout(() => { void load() }, POLL_MS)
    }
    void load()
    return () => {
      stopped = true
      controller?.abort()
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [props.session])

  const rows = useMemo(() => rowsOf(body?.records ?? []), [body])
  const shown = onlyTouched ? rows.filter(row => toneOf(row) === 'touched' || toneOf(row) === 'error') : rows
  const rowKey = (row: Row, index: number) => `${row.request}-${row.kind}-${row.record.at ?? ''}-${index}`
  const routed = rows.filter(row => row.kind === 'route')
  const mounts = rows.filter(row => row.kind === 'mount')
  const handled = mounts.filter(row => {
    const m = mountOf(row.record)
    return m.via === 'model' && ((m.cardId !== undefined && m.cardId !== '') || m.stateId !== undefined || m.adapterId !== undefined)
  }).length
  const current = mounts.at(-1)
  const currentCard = current === undefined ? undefined : mountOf(current.record).cardId
  const selectedRow = selected === undefined ? undefined : shown.find((row, index) => rowKey(row, index) === selected)

  if (props.session.trim() === '') return <div className="rl-root"><p className="rl-empty">未选择会话。</p></div>
  if (error !== undefined && body === undefined) return <div className="rl-root"><p className="rl-notice rwkv-error">读取轨迹失败：{error}</p></div>
  if (body === undefined) return <div className="rl-root"><p className="rl-empty">加载中…</p></div>
  if (rows.length === 0) {
    return (
      <div className="rl-root">
        {error !== undefined ? <p className="rl-notice rwkv-error">刷新失败（已保留旧数据）：{error}</p> : null}
        <p className="rl-empty">
          这个会话还没有记录。发一条消息后，这里会显示每次请求的路由选择、挂载结果和执行产出。
        </p>
        {body.recording === false ? <p className="rl-notice">注意：轨迹落盘已在设置里关闭。</p> : null}
      </div>
    )
  }

  return (
    <div className="rl-root">
      <div className="rl-toolbar">
        <div className="rl-toggles">
          <button type="button" className="rl-toggle" aria-pressed={onlyTouched} onClick={() => { setOnlyTouched(value => !value); setSelected(undefined) }}>
            只看兜底
          </button>
        </div>
        <span className="rl-summary">
          {shown.length} 条记录 · {routed.length} 次路由 · {handled} 次选中能力
          {currentCard !== undefined ? ` · 当前挂载 ${currentCard === '' ? '无' : currentCard}` : ''}
        </span>
      </div>
      <TokenBar
        rows={onlyTouched ? shown : rows}
        selectedRequest={selectedRow?.request}
        onPick={request => {
          const index = shown.findIndex(row => row.request === request && (row.kind === 'answer' || row.kind === 'internal'))
          if (index >= 0) setSelected(rowKey(shown[index]!, index))
        }}
      />
      {error !== undefined ? <p className="rl-notice rwkv-error">刷新失败（显示上次数据）：{error}</p> : null}
      {body.recording === false ? <p className="rl-notice">轨迹只在内存里，DSH 重启后清空。</p> : null}
      <div className={`rl-body${selectedRow === undefined ? '' : ' rl-body-open'}`}>
        <div className="rl-ledger">
          {shown.map((row, index) => {
            const key = rowKey(row, index)
            const tone = toneOf(row)
            const first = index === 0 || shown[index - 1]!.request !== row.request
            return (
              <button
                key={key}
                type="button"
                className={`rl-row${first ? ' rl-row-first' : ''}${selected === key ? ' rl-row-selected' : ''}`}
                onClick={() => setSelected(currentKey => currentKey === key ? undefined : key)}
              >
                <span className="rl-row-ordinal">{first ? `#${row.request + 1}` : ''}</span>
                <span className={`rl-tag rl-tone-${tone}`}>{KIND_TAG[row.kind]}</span>
                <span className="rl-row-text">{previewOf(row)}</span>
                <span className="rl-row-time">{timeOf(row.record.at)}</span>
              </button>
            )
          })}
        </div>
        {selectedRow === undefined ? null : <Inspector row={selectedRow} onClose={() => setSelected(undefined)} />}
      </div>
      <p className="rl-footnote">{body.dir ?? ''}</p>
    </div>
  )
}
