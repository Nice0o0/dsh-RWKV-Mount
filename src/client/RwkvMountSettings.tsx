// The "RWKV Mount" settings section, laid out like DSH's native Models section:
// one collapsible card per model with an inline editor, an add button, then the
// capability catalog, the routing policy, and the run parameters.
//
// Every control except a model's editor writes immediately. The editor is the one
// place that holds a draft: writing model fields one at a time would persist an
// incomplete model on the first keystroke and, because the Host validates on
// write, close the editor out from under the user. The draft is saved once, by its
// own button, and cancelled as a whole.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Check, Field, NumberInput, SelectInput, TextInput } from './fields.tsx'
import { Segment } from './Segment.tsx'
import { DIRECTIVE_HELP } from '../core/directives.ts'
import { isHttpUrl, normalizeBaseURL } from './url.ts'
import type { ConfigFormLike, ConfigFormSnapshot } from './index.tsx'

/** Mirrors `src/core/dispatch.ts`'s DEFAULT_ROUTE_POLICY. */
const DEFAULT_TOPIC_SHIFT_THRESHOLD = 0.05

export interface ModelDraft {
  id: string
  name?: string
  baseURL: string
  model: string
  apiKey?: string
  contextWindow?: number
  stateId?: string
  adapterId?: string
}

const BLANK_MODEL: ModelDraft = { id: '', baseURL: 'http://127.0.0.1:8000', model: '', contextWindow: 32768 }

interface Settings {
  models: ModelDraft[]
  catalogPath: string
  routeEveryMessage: boolean
  routeOnTopicShift: boolean
  topicShiftThreshold: number
  refreshEveryMessages: number
  routerStateId: string
  routerAdapterId: string
  fixedStateId: string
  fixedAdapterId: string
  fixedAdapterScale: number
  thinking: 'off' | 'full'
  historyEmptyThink: boolean
  maxSteps: number
  maxConsecutiveFailures: number
  protocolRetries: number
  decisionMaxTokens: number
  answerMaxTokens: number
  loopGuard: boolean
  outputRepairs: boolean
  guards: boolean
  currentDate: boolean
  editMode: 'tolerant' | 'line-edit' | 'literal'
  historyMode: 'auto-fold' | 'full' | 'relay' | 'worklist'
  recordTraces: boolean
  traceDir: string
}

const DEFAULTS: Settings = {
  models: [],
  catalogPath: '',
  routeEveryMessage: false,
  routeOnTopicShift: true,
  topicShiftThreshold: DEFAULT_TOPIC_SHIFT_THRESHOLD,
  refreshEveryMessages: 0,
  routerStateId: '',
  routerAdapterId: '',
  fixedStateId: '',
  fixedAdapterId: '',
  fixedAdapterScale: 1,
  thinking: 'full',
  historyEmptyThink: true,
  maxSteps: 15,
  maxConsecutiveFailures: 2,
  protocolRetries: 2,
  decisionMaxTokens: 4096,
  answerMaxTokens: 4096,
  loopGuard: true,
  outputRepairs: true,
  guards: true,
  currentDate: true,
  editMode: 'tolerant',
  historyMode: 'auto-fold',
  recordTraces: true,
  traceDir: '',
}

function normalize(value: unknown): Settings {
  const raw = typeof value === 'object' && value !== null ? value as Partial<Settings> : {}
  return {
    ...DEFAULTS,
    ...raw,
    models: (raw.models ?? []).map(model => ({ ...model })),
    topicShiftThreshold: typeof raw.topicShiftThreshold === 'number' ? raw.topicShiftThreshold : DEFAULTS.topicShiftThreshold,
  }
}

/** Drops blank optional fields so the Host schema sees absent values, not empty strings. */
function cleanModel(model: ModelDraft): ModelDraft {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(model)) {
    if (value === '' || value === undefined) continue
    result[key] = typeof value === 'string' ? value.trim() : value
  }
  return result as unknown as ModelDraft
}

function modelFailure(model: ModelDraft, others: readonly ModelDraft[]): string | undefined {
  if (!model.id.trim()) return '请填写模型 ID'
  if (!/^[A-Za-z0-9][\w.-]*$/.test(model.id.trim())) return '模型 ID 只能包含字母、数字、点、下划线和连字符'
  if (others.some(other => other.id === model.id.trim())) return `已有一个模型叫 ${model.id}`
  if (!isHttpUrl(normalizeBaseURL(model.baseURL))) return '服务地址需要是 IP:端口 或 http(s) 地址'
  if (!model.model.trim()) return '请填写上游模型 ID'
  return undefined
}

/** `GET /api/rwkv-mount/catalog`: every card with its live status. */
interface CatalogSummary {
  path: string
  cards: { id: string; name: string; ready: boolean; reason?: string }[]
  stateIds?: string[]
  adapterIds?: string[]
  error?: string
}

const CATALOG_ROUTE = '/api/rwkv-mount/catalog'

function CatalogStatus(props: {
  path: string
  summary: CatalogSummary | undefined
  failure: string | undefined
  busy: boolean
  onRefresh: () => void
}) {
  if (props.path.trim() === '') {
    return (
      <p className="rwkv-hint">
        未配置能力目录。设置后，每条消息会先由基模判断该挂哪个能力，再把原始 prompt 交给挂载后的模型。
        留空时，若配置了下方「固定挂载」或使用对话指令仍会生效；否则走模型兜底配置。
      </p>
    )
  }
  const { summary, failure, busy } = props
  const ready = summary?.cards.filter(card => card.ready).length ?? 0
  const total = summary?.cards.length ?? 0
  return (
    <div className="rwkv-catalog">
      <div className="rwkv-catalog-head">
        <span className="rwkv-hint">
          {failure !== undefined
            ? `无法读取能力状态：${failure}`
            : summary === undefined
              ? (busy ? '正在读取…' : '尚未读取')
              : `可挂载 ${ready} / ${total} 个能力`}
        </span>
        <button type="button" className="rwkv-btn rwkv-secondary" disabled={busy} onClick={props.onRefresh}>
          {busy ? '刷新中…' : '刷新状态'}
        </button>
      </div>
      {summary !== undefined && summary.cards.length > 0 ? (
        <ul className="rwkv-rows">
          {summary.cards.map(card => (
            <li key={card.id} className="rwkv-row">
              <span className={card.ready ? 'rwkv-badge rwkv-badge-ok' : 'rwkv-badge rwkv-badge-bad'}>
                {card.ready ? '可用' : '不可用'}
              </span>
              <span className="rwkv-row-id">{card.id}</span>
              <span className="rwkv-row-name">{card.name}</span>
              {card.reason !== undefined ? <span className="rwkv-hint">{card.reason}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {summary !== undefined && (summary.stateIds?.length ?? 0) + (summary.adapterIds?.length ?? 0) > 0 ? (
        <p className="rwkv-hint">
          服务器上可直接用指令指定的 id：
          {(summary.stateIds ?? []).length > 0 ? ` state ${summary.stateIds!.join('、')}` : ''}
          {(summary.adapterIds ?? []).length > 0 ? ` adapter ${summary.adapterIds!.join('、')}` : ''}
        </p>
      ) : null}
    </div>
  )
}

/**
 * The inline model editor.
 *
 * Holds the draft locally and saves on its own button, like DSH's native model
 * card. Writing each keystroke to the Host persisted half-typed models and made
 * the Host's validation reject the write, which closed the editor mid-edit.
 */
function ModelEditor(props: {
  initial: ModelDraft
  others: readonly ModelDraft[]
  disabled: boolean
  isNew: boolean
  onCancel: () => void
  onSave: (model: ModelDraft) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<ModelDraft>({ ...props.initial })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const mountedRef = useRef(true)
  useEffect(() => () => { mountedRef.current = false }, [])
  const set = <K extends keyof ModelDraft>(key: K, value: ModelDraft[K]) => {
    setDraft(current => ({ ...current, [key]: value }))
    setFailure(undefined)
  }
  const disabled = props.disabled || busy
  const invalid = modelFailure(draft, props.others)
  const save = async () => {
    setBusy(true)
    try {
      const ok = await props.onSave(cleanModel({ ...draft, baseURL: normalizeBaseURL(draft.baseURL) }))
      if (mountedRef.current && !ok) {
        setFailure('DSH 没有接受这份配置（校验失败，或配置已在别处修改），草稿已保留')
      }
    } catch (error) {
      if (mountedRef.current) setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      if (mountedRef.current) setBusy(false)
    }
  }
  return (
    <div className="rwkv-editor">
      <div className="rwkv-editor-head">
        <span className="rwkv-editor-title">{draft.name || draft.id || (props.isNew ? '新模型' : '模型')}</span>
        <span className="rwkv-editor-sub">rwkv-mount/{draft.id || '…'}</span>
      </div>
      <div className="rwkv-grid">
        <Field label="模型 ID" hint="DSH 里选择模型时显示的名字">
          <TextInput value={draft.id} disabled={disabled} placeholder="rwkv-2.9b" onChange={value => set('id', value)} />
        </Field>
        <Field label="显示名" hint="留空则同模型 ID">
          <TextInput value={draft.name} disabled={disabled} placeholder="默认同模型 ID" onChange={value => set('name', value)} />
        </Field>
        <Field label="服务地址" hint="RWKV-Infer4CUDA（或 rwkv_lightning_cuda）的地址，填到端口">
          <TextInput value={draft.baseURL} disabled={disabled} placeholder="127.0.0.1:8000" onChange={value => set('baseURL', value)} />
        </Field>
        <Field label="上游模型 ID" hint="/v1/models 里的 id">
          <TextInput value={draft.model} disabled={disabled} placeholder="rwkv7-g1m-2.9b-…" onChange={value => set('model', value)} />
        </Field>
        <Field label="服务密码" hint="服务端 --password 的值；没设就留空">
          <TextInput value={draft.apiKey} disabled={disabled} type="password" onChange={value => set('apiKey', value === '' ? undefined : value)} />
        </Field>
        <Field label="上下文窗口" hint="告诉 DSH 的窗口大小">
          <NumberInput value={draft.contextWindow} disabled={disabled} integer min={1} placeholder="32768" onChange={value => set('contextWindow', value)} />
        </Field>
      </div>
      <p className="rwkv-hint">有 catalogPath 时，下面两项被能力卡取代；留空则始终用它们。</p>
      <div className="rwkv-grid">
        <Field label="兜底 state ID">
          <TextInput value={draft.stateId} disabled={disabled} onChange={value => set('stateId', value === '' ? undefined : value)} />
        </Field>
        <Field label="兜底 adapter ID">
          <TextInput value={draft.adapterId} disabled={disabled} onChange={value => set('adapterId', value === '' ? undefined : value)} />
        </Field>
      </div>
      {failure !== undefined ? <p className="rwkv-error">{failure}</p> : null}
      {invalid !== undefined ? <p className="rwkv-hint">{invalid}</p> : null}
      <div className="rwkv-editor-actions">
        <button type="button" className="rwkv-btn rwkv-secondary" disabled={busy} onClick={props.onCancel}>取消</button>
        <button type="button" className="rwkv-btn rwkv-primary" disabled={disabled || invalid !== undefined} onClick={() => void save()}>
          {busy ? '保存中…' : '保存'}
        </button>
      </div>
    </div>
  )
}

/** One model's collapsed card: a summary line and an 编辑 button. */
function ModelCard(props: {
  model: ModelDraft
  others: readonly ModelDraft[]
  disabled: boolean
  onSave: (next: ModelDraft) => Promise<boolean>
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const model = props.model
  return (
    <li className="rwkv-card">
      <div className="rwkv-card-head">
        <span className="rwkv-card-title">{model.name || model.id || '(未命名)'}</span>
        <span className="rwkv-card-meta">{model.baseURL}</span>
        <span className="rwkv-card-meta">{model.model || '(未填上游模型)'}</span>
        <button
          type="button"
          className="rwkv-btn rwkv-secondary"
          onClick={() => {
            setOpen(value => {
              if (value) setRemoving(false)
              return !value
            })
          }}
        >
          {open ? '收起' : '编辑'}
        </button>
      </div>
      {open ? (
        <>
          <ModelEditor
            initial={model}
            others={props.others}
            disabled={props.disabled}
            isNew={false}
            onCancel={() => { setOpen(false); setRemoving(false) }}
            onSave={async next => {
              const ok = await props.onSave(next)
              if (ok) {
                setOpen(false)
                setRemoving(false)
              }
              return ok
            }}
          />
          {removing ? (
            <div className="rwkv-editor-actions">
              <span className="rwkv-hint">删除 {model.id}？</span>
              <button type="button" className="rwkv-btn rwkv-secondary" onClick={() => setRemoving(false)}>取消</button>
              <button type="button" className="rwkv-btn rwkv-danger" disabled={props.disabled} onClick={props.onRemove}>删除</button>
            </div>
          ) : (
            <div className="rwkv-editor-actions">
              <button type="button" className="rwkv-btn rwkv-danger" disabled={props.disabled} onClick={() => setRemoving(true)}>删除此模型</button>
            </div>
          )}
        </>
      ) : null}
    </li>
  )
}

export function RwkvMountSettings(props: { form: ConfigFormLike; explain: (field: string, value: unknown, revision: number | undefined) => Promise<string> }) {
  const subscribe = useCallback((listener: () => void) => props.form.subscribe(listener), [props.form])
  const getSnapshot = useCallback(() => props.form.getSnapshot(), [props.form])
  const snapshot: ConfigFormSnapshot = useSyncExternalStore(subscribe, getSnapshot)
  const config = normalize(snapshot.value)
  const [error, setError] = useState<string | undefined>(undefined)
  const [adding, setAdding] = useState<ModelDraft | undefined>(undefined)
  // Single shared fetch of `/api/rwkv-mount/catalog` feeding both the catalog
  // status list and the fixed-mount datalist options (even when catalogPath is empty).
  const [catalogSummary, setCatalogSummary] = useState<CatalogSummary | undefined>(undefined)
  const [catalogFailure, setCatalogFailure] = useState<string | undefined>(undefined)
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const modelsKey = useMemo(
    () => JSON.stringify(config.models.map(m => [m.id, m.baseURL, m.apiKey ?? ''])),
    [config.models],
  )
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const run = async () => {
      setCatalogBusy(true)
      try {
        const response = await fetch(CATALOG_ROUTE, {
          headers: { accept: 'application/json' },
          signal: controller.signal,
        })
        let body: (CatalogSummary & { error?: string }) | undefined
        try {
          body = await response.json() as CatalogSummary & { error?: string }
        } catch {
          // Non-JSON error body (e.g. reverse proxy 502 HTML).
        }
        if (!active) return
        if (!response.ok || body === undefined) {
          setCatalogFailure(body?.error ?? `HTTP ${response.status}`)
          setCatalogSummary(undefined)
        } else if (body.error !== undefined) {
          setCatalogFailure(body.error)
          setCatalogSummary(body)
        } else {
          setCatalogSummary(body)
          setCatalogFailure(undefined)
        }
      } catch (cause) {
        if (!active || controller.signal.aborted) return
        setCatalogFailure(cause instanceof Error ? cause.message : String(cause))
        setCatalogSummary(undefined)
      } finally {
        if (active) setCatalogBusy(false)
      }
    }
    void run()
    return () => {
      active = false
      controller.abort()
    }
  }, [config.catalogPath, modelsKey, refreshTick])

  /** Writes one field immediately and surfaces the Host's refusal reason. */
  const write = useCallback(async (field: keyof Settings, value: unknown) => {
    setError(undefined)
    const attemptedRevision = props.form.getSnapshot().revision
    const accepted = value === undefined || value === ''
      ? await props.form.unset(field)
      : await props.form.set(field, value)
    if (accepted) return true
    const reason = await props.explain(field, value, attemptedRevision)
    setError(`保存 ${String(field)} 被拒绝${reason === '' ? '' : `：${reason}`}`)
    return false
  }, [props.form, props.explain])

  if (snapshot.status === 'loading') return <section className="rwkv-section"><p className="rwkv-hint">正在读取配置…</p></section>
  if (snapshot.status === 'unavailable') {
    return <section className="rwkv-section"><p className="rwkv-hint">这个配置不可用：插件没有在当前 profile 中注册。</p></section>
  }

  const disabled = !snapshot.writable
  const routeSummary = config.routeEveryMessage
    ? '每条消息都重新判断'
    : config.routeOnTopicShift
      ? `沿用挂载，换话题时重新判断（阈值 ${config.topicShiftThreshold}）`
      : '沿用挂载，只在明确要求切换时重新判断'

  return (
    <section className="rwkv-section">
      <h2 className="rwkv-title">RWKV Mount</h2>
      <p className="rwkv-intro">
        每条消息先用<strong>裸基模</strong>判断该挂哪个 state/adapter，挂好之后再把<strong>原始 prompt</strong>交给挂载后的模型执行。
      </p>
      {error !== undefined ? <p className="rwkv-error">{error}</p> : null}

      <h3 className="rwkv-subtitle">推理服务</h3>
      <ul className="rwkv-cards">
        {config.models.map((model, index) => (
          <ModelCard
            key={model.id || String(index)}
            model={model}
            others={config.models.filter((_, at) => at !== index)}
            disabled={disabled}
            onSave={next => write('models', config.models.map((item, at) => at === index ? next : item))}
            onRemove={() => void write('models', config.models.filter((_, at) => at !== index))}
          />
        ))}
      </ul>
      {adding !== undefined ? (
        <div className="rwkv-card">
          <ModelEditor
            initial={adding}
            others={config.models}
            disabled={disabled}
            isNew
            onCancel={() => setAdding(undefined)}
            onSave={async next => {
              const ok = await write('models', [...config.models, next])
              if (ok) setAdding(undefined)
              return ok
            }}
          />
        </div>
      ) : (
        <button type="button" className="rwkv-btn rwkv-primary" disabled={disabled} onClick={() => setAdding({ ...BLANK_MODEL })}>
          添加模型
        </button>
      )}

      <h3 className="rwkv-subtitle">能力目录</h3>
      <Field label="catalogPath" wide hint="能力卡片 JSON 的绝对路径。留空则不做路由。">
        <TextInput value={config.catalogPath} disabled={disabled} onChange={value => void write('catalogPath', value)} placeholder="/path/to/capabilities.json" />
      </Field>
      <CatalogStatus
        path={config.catalogPath}
        summary={catalogSummary}
        failure={catalogFailure}
        busy={catalogBusy}
        onRefresh={() => setRefreshTick(tick => tick + 1)}
      />

      <h3 className="rwkv-subtitle">固定挂载</h3>
      <p className="rwkv-hint">
        填了就让每条消息都挂它，完全跳过路由判断——相当于「就用这个，别猜了」。
        留空则按能力目录路由。对话里的 <code>@state:</code> / <code>@adapter:</code> 指令可以临时覆盖这里。
      </p>
      <div className="rwkv-grid">
        <Field label="固定 state ID" hint="留空 = 不固定；输入框会列出服务器上已有的">
          <TextInput value={config.fixedStateId} disabled={disabled} list="rwkv-mount-states" onChange={value => void write('fixedStateId', value)} placeholder="选择或填写" />
          <datalist id="rwkv-mount-states">{(catalogSummary?.stateIds ?? []).map(id => <option key={id} value={id} />)}</datalist>
        </Field>
        <Field label="固定 adapter ID" hint="留空 = 不固定；输入框会列出服务器上已有的">
          <TextInput value={config.fixedAdapterId} disabled={disabled} list="rwkv-mount-adapters" onChange={value => void write('fixedAdapterId', value)} placeholder="选择或填写" />
          <datalist id="rwkv-mount-adapters">{(catalogSummary?.adapterIds ?? []).map(id => <option key={id} value={id} />)}</datalist>
        </Field>
        <Field label="adapter 缩放" hint="只在填了 adapter 时生效">
          <NumberInput value={config.fixedAdapterScale} disabled={disabled} min={0} onChange={value => void write('fixedAdapterScale', value ?? 1)} />
        </Field>
      </div>

      <h3 className="rwkv-subtitle">在对话里直接指定</h3>
      <p className="rwkv-hint">
        默认由基模自己判断该挂什么。想绕过它、直接点名时，在消息开头写指令（只对这条消息生效，之后仍按原挂载）：
      </p>
      <ul className="rwkv-rows">
        {DIRECTIVE_HELP.map(entry => (
          <li key={entry.syntax} className="rwkv-row">
            <code className="rwkv-row-id">{entry.syntax}</code>
            <span className="rwkv-row-name">{entry.meaning}</span>
          </li>
        ))}
      </ul>

      <h3 className="rwkv-subtitle">挂载时机</h3>
      <p className="rwkv-hint">当前：{routeSummary}。一次路由 = 一次额外生成；换挂载会让服务端前缀缓存失效。</p>
      <Check checked={config.routeEveryMessage} disabled={disabled} label="每条消息都重新判断" onChange={value => void write('routeEveryMessage', value)} />
      <Check checked={config.routeOnTopicShift} disabled={disabled} label="检测到换话题时重新判断" onChange={value => void write('routeOnTopicShift', value)} />
      <div className="rwkv-grid">
        <Field label="换话题阈值" hint="相似度低于此值算换话题；越大越容易重新判断">
          <NumberInput value={config.topicShiftThreshold} disabled={disabled} min={0} onChange={value => void write('topicShiftThreshold', value ?? DEFAULT_TOPIC_SHIFT_THRESHOLD)} />
        </Field>
        <Field label="每 N 条消息重新判断" hint="0 表示不按条数刷新">
          <NumberInput value={config.refreshEveryMessages} disabled={disabled} integer min={0} onChange={value => void write('refreshEveryMessages', value ?? 0)} />
        </Field>
      </div>

      <h3 className="rwkv-subtitle">路由阶段用的挂载</h3>
      <p className="rwkv-hint">留空表示路由跑在裸基模上。基模格式不稳时可挂一个 agent state 稳定路由。</p>
      <div className="rwkv-grid">
        <Field label="路由 state ID">
          <TextInput value={config.routerStateId} disabled={disabled} onChange={value => void write('routerStateId', value)} />
        </Field>
        <Field label="路由 adapter ID">
          <TextInput value={config.routerAdapterId} disabled={disabled} onChange={value => void write('routerAdapterId', value)} />
        </Field>
      </div>

      <h3 className="rwkv-subtitle">执行阶段</h3>
      <Field asGroup label="思考模式" hint="full 让 prompt 以 Assistant: <think 结尾">
        <Segment
          value={config.thinking}
          disabled={disabled}
          options={[['full', '开（完整思考）'], ['off', '关']] as const}
          onChange={value => void write('thinking', value)}
        />
      </Field>
      <Check checked={config.historyEmptyThink} disabled={disabled} label="历史步骤不带思考（空 <think></think>）" onChange={value => void write('historyEmptyThink', value)} />
      <div className="rwkv-grid">
        <Field label="每轮最多步数" hint="超过后撤掉工具强制收尾">
          <NumberInput value={config.maxSteps} disabled={disabled} integer min={1} onChange={value => void write('maxSteps', value ?? DEFAULTS.maxSteps)} />
        </Field>
        <Field label="连续失败封禁">
          <NumberInput value={config.maxConsecutiveFailures} disabled={disabled} integer min={0} onChange={value => void write('maxConsecutiveFailures', value ?? DEFAULTS.maxConsecutiveFailures)} />
        </Field>
        <Field label="格式重问次数">
          <NumberInput value={config.protocolRetries} disabled={disabled} integer min={0} onChange={value => void write('protocolRetries', value ?? DEFAULTS.protocolRetries)} />
        </Field>
        <Field label="决定阶段 token 上限">
          <NumberInput value={config.decisionMaxTokens} disabled={disabled} integer min={1} onChange={value => void write('decisionMaxTokens', value ?? DEFAULTS.decisionMaxTokens)} />
        </Field>
        <Field label="作答阶段 token 上限">
          <NumberInput value={config.answerMaxTokens} disabled={disabled} integer min={1} onChange={value => void write('answerMaxTokens', value ?? DEFAULTS.answerMaxTokens)} />
        </Field>
      </div>
      <div className="rwkv-grid">
        <Field label="编辑模式">
          <SelectInput
            value={config.editMode}
            options={[['tolerant', 'tolerant（容错匹配）'], ['line-edit', 'line-edit（语义锚点）'], ['literal', 'literal（精确匹配）']] as const}
            onChange={value => void write('editMode', value === '' ? DEFAULTS.editMode : value)}
            disabled={disabled}
          />
        </Field>
        <Field label="上下文管理">
          <SelectInput
            value={config.historyMode}
            options={[['auto-fold', 'auto-fold（默认）'], ['full', 'full（不折叠）'], ['worklist', 'worklist（工单）'], ['relay', 'relay（接力卡）']] as const}
            onChange={value => void write('historyMode', value === '' ? DEFAULTS.historyMode : value)}
            disabled={disabled}
          />
        </Field>
      </div>

      <h3 className="rwkv-subtitle">兜底与排查</h3>
      <Check checked={config.loopGuard} disabled={disabled} label="复读截断" onChange={value => void write('loopGuard', value)} />
      <Check checked={config.outputRepairs} disabled={disabled} label="修正模型输出（解析容错、工具名/参数纠正）" onChange={value => void write('outputRepairs', value)} />
      <Check checked={config.guards} disabled={disabled} label="插件兜底（格式重问、重复拦截、强制收尾）" onChange={value => void write('guards', value)} />
      <Check checked={config.recordTraces} disabled={disabled} label="记录运行轨迹（对话视图的 RWKV 标签页）" onChange={value => void write('recordTraces', value)} />
      <Field label="trace 目录" hint="留空则写在 DSH 会话目录旁边">
        <TextInput value={config.traceDir} disabled={disabled} onChange={value => void write('traceDir', value)} />
      </Field>
    </section>
  )
}
