// rwkv_lightning CUDA raw continuation: POST /v1/batch/completions with
// `contents`, integer stop_tokens, optional uploaded state_id or adapter_id.
// Ported from RWKV-Agent internal/continuation/rwkvlightning.

import { openAsBlob } from 'node:fs'
import { basename } from 'node:path'
import {
  BackendError,
  responseError,
  v1Root,
  type GenerateRequest,
  type GenerateResult,
  type Generator,
} from './generator.ts'
import { readCompletionStream } from './stream.ts'

/** rwkv_lightning_cuda rejects state uploads over 512 MiB. */
export const MAX_STATE_UPLOAD_BYTES = 512 << 20
/**
 * The server's request-body cap is the state limit plus 1 MiB of form overhead,
 * and adapter registration goes through the same cap. Cloudflare-fronted
 * endpoints stop at 100 MB earlier; their 413 is explained in registeredAdapter.
 */
export const MAX_ADAPTER_UPLOAD_BYTES = MAX_STATE_UPLOAD_BYTES

export interface LightningConfig {
  readonly baseURL: string
  readonly model: string
  readonly password?: string
  readonly adapterId?: string
  readonly stateId?: string
  /** EOS only: 24281 (bare "User") also cuts "User(...)" inside thinking and code. */
  readonly stopTokens?: readonly number[]
  readonly headers?: Readonly<Record<string, string>>
  readonly loopGuard?: boolean
}

/**
 * Server-side text stops applied to every request.
 *
 * Four separate failures motivate these, all observed on rwkv_lightning_cuda:
 *
 *  - `stop_tokens: [0]` is not reliable: a capability trained to end with EOS
 *    keeps sampling past it and the server streams the NUL as `\u0000` until
 *    max_tokens. Hence the literal NUL.
 *  - A model that answered correctly then keeps going writes the next turn
 *    itself (`\n\nUser: ...`), or fabricates a tool catalog (`System: <tools>`).
 *  - Some checkpoints learned several terminator spellings. `<EOD>` is four
 *    ordinary tokens, not a special one, so it has to be listed by hand —
 *    without it a correct answer is followed by a hallucinated transcript and the
 *    whole generation parses as malformed.
 */
const DEFAULT_TEXT_STOPS: readonly string[] = [
  '\u0000',
  '\n\nUser:',
  '\nUser:',
  '<EOD>',
  '\n\nSystem:',
]

export interface AdapterInfo {
  readonly id: string
  readonly version?: string
  readonly manifest?: Record<string, unknown>
}

/** One entry of `GET /v1/state/list` (and the upload response). */
export interface StateInfo {
  readonly state_id: string
  readonly filename?: string
  readonly original_filename?: string
  readonly size_bytes?: number
  readonly layers?: number
  readonly heads?: number
  readonly head_size?: number
  readonly created_ms?: number
  readonly uploaded_at?: string
}

export class LightningClient implements Generator {
  private readonly config: LightningConfig
  private readonly root: string

  constructor(config: LightningConfig) {
    this.config = config
    this.root = v1Root(config.baseURL)
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    // Ask for uncompressed JSON so rwkv_router gateways do not trip over gzipped backend adapter lists.
    const merged = { ...this.config.headers, ...extra }
    const hasAcceptEncoding = Object.keys(merged).some(key => key.toLowerCase() === 'accept-encoding')
    return hasAcceptEncoding ? merged : { 'accept-encoding': 'identity', ...merged }
  }

  async generate(request: GenerateRequest, onDelta?: (text: string) => void): Promise<GenerateResult> {
    const controller = new AbortController()
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal
    // A per-request mount fully replaces the client's configured defaults, so a
    // card that names only a state runs with no adapter rather than silently
    // inheriting one. Capability cards are the single place that decides what a
    // request is mounted with, which keeps a mis-mounted request explainable.
    const stateId = request.mount !== undefined ? request.mount.stateId : this.config.stateId
    const adapterId = request.mount !== undefined ? request.mount.adapterId : this.config.adapterId
    const adapterScale = request.mount?.adapterScale
    const adapterVersion = request.mount?.adapterVersion
    const body = {
      model: this.config.model,
      contents: [request.prompt],
      max_tokens: request.maxTokens,
      // Text stops only: the server rejects `stop` together with `stop_tokens`
      // ("mutually exclusive"), and `stop_tokens: [0]` is unreliable anyway — a
      // capability trained to end with EOS keeps sampling past it and the server
      // streams the NUL as `\u0000` until max_tokens. These text stops cut both
      // that and the "model writes the next turn itself" failure. The base
      // plugin's own client-side stops still apply on top.
      stop: [...DEFAULT_TEXT_STOPS],
      temperature: request.sampling.temperature,
      top_k: request.sampling.topK,
      top_p: request.sampling.topP,
      alpha_presence: request.sampling.presencePenalty,
      alpha_frequency: request.sampling.frequencyPenalty,
      alpha_decay: request.sampling.penaltyDecay,
      stream: true,
      chunk_size: 1,
      ...stateId ? { state_id: stateId } : {},
      ...adapterId ? { adapter_id: adapterId } : {},
      ...adapterId && adapterVersion ? { adapter_version: adapterVersion } : {},
      ...adapterId && adapterScale !== undefined ? { adapter_scale: adapterScale } : {},
      ...this.config.password ? { password: this.config.password } : {},
    }
    const response = await fetch(`${this.root}/batch/completions`, {
      method: 'POST',
      headers: this.headers({
        'content-type': 'application/json',
        ...request.sessionId ? { 'x-rwkv-session-id': request.sessionId } : {},
      }),
      body: JSON.stringify(body),
      signal,
    })
    if (!response.ok || response.body === null) throw await responseError(response, this.config.password)
    try {
      return await readCompletionStream(response.body, data => {
        const chunk = data as {
          choices?: { index?: number; delta?: { content?: string }; finish_reason?: string }[]
          usage?: { prompt_tokens?: number; completion_tokens?: number }
          error?: unknown
        }
        const choice = chunk.choices?.find(item => (item.index ?? 0) === 0)
        return {
          delta: choice?.delta?.content ?? '',
          ...choice?.finish_reason ? { finish: choice.finish_reason } : {},
          ...chunk.usage?.prompt_tokens ? { promptTokens: chunk.usage.prompt_tokens } : {},
          ...chunk.usage?.completion_tokens ? { completionTokens: chunk.usage.completion_tokens } : {},
          ...chunk.error ? { error: JSON.stringify(chunk.error) } : {},
        }
      }, {
        stops: request.stops,
        maxTokens: request.maxTokens,
        loopGuard: this.config.loopGuard ?? true,
        ...onDelta ? { onDelta } : {},
        abort: () => controller.abort(),
      })
    } catch (error) {
      if (request.signal?.aborted) return { text: '', finish: 'cancelled' }
      throw error
    }
  }

  /** Initial states uploaded to the server (`GET /v1/state/list`), newest first. */
  async listStates(): Promise<StateInfo[]> {
    const response = await fetch(`${this.root}/state/list`, {
      headers: this.headers(this.auth()),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 404 || response.status === 405) {
      throw new BackendError(`deployment has no /v1/state/list route (HTTP ${response.status})`, 'STATES_UNSUPPORTED', response.status)
    }
    if (!response.ok) throw await responseError(response, this.config.password)
    const body = await response.json() as { data?: StateInfo[] }
    return body.data ?? []
  }

  /** Uploads a local state file (`.pth`). Returns the server's entry; its `state_id` is the file stem plus a UUID. */
  async uploadState(file: string): Promise<StateInfo> {
    return this.uploadStateBlob(await openAsBlob(file), basename(file))
  }

  /** Uploads state bytes already in memory (the settings page sends the browser's file through the Host). */
  async uploadStateBlob(blob: Blob, fileName: string): Promise<StateInfo> {
    if (blob.size > MAX_STATE_UPLOAD_BYTES) {
      throw new BackendError(`state file is ${Math.floor(blob.size / (1024 * 1024))} MB, over the server's ${Math.floor(MAX_STATE_UPLOAD_BYTES / (1024 * 1024))} MB upload limit`, 'PAYLOAD_TOO_LARGE')
    }
    const form = new FormData()
    form.set('file', blob, fileName)
    const response = await fetch(`${this.root}/state/upload`, {
      method: 'POST',
      headers: this.headers(this.auth()),
      body: form,
      signal: AbortSignal.timeout(120_000),
    })
    if (response.status === 404 || response.status === 405) {
      throw new BackendError(`deployment has no /v1/state/upload route (HTTP ${response.status})`, 'STATES_UNSUPPORTED', response.status)
    }
    if (!response.ok) throw await responseError(response, this.config.password)
    const body = await response.json() as StateInfo
    if (!body.state_id) throw new BackendError('upload response has no state_id', 'PROVIDER_PROTOCOL_ERROR')
    return body
  }

  async deleteState(stateId: string): Promise<void> {
    const response = await fetch(`${this.root}/state/delete`, {
      method: 'DELETE',
      headers: this.headers({ 'content-type': 'application/json', ...this.auth() }),
      body: JSON.stringify({ state_id: stateId }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw await responseError(response, this.config.password)
  }

  async listAdapters(): Promise<AdapterInfo[]> {
    const response = await fetch(`${this.root}/adapters`, {
      headers: this.headers(this.auth()),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 404 || response.status === 405) {
      throw new BackendError(`deployment has no /v1/adapters route (HTTP ${response.status})`, 'ADAPTERS_UNSUPPORTED', response.status)
    }
    if (!response.ok) throw await responseError(response, this.config.password)
    const body = await response.json() as { data?: AdapterInfo[] }
    return body.data ?? []
  }

  /** Uploads adapter bytes already in memory (the settings page sends the browser's file through the Host). */
  async uploadAdapterBlob(adapterId: string, blob: Blob, fileName: string): Promise<string> {
    if (blob.size > MAX_ADAPTER_UPLOAD_BYTES) {
      throw new BackendError(
        `adapter file is ${Math.floor(blob.size / (1024 * 1024))} MB, over the server's ${Math.floor(MAX_ADAPTER_UPLOAD_BYTES / (1024 * 1024))} MB request limit; upload adapter-final.pth, not a full training checkpoint`,
        'PAYLOAD_TOO_LARGE',
        413,
      )
    }
    const form = new FormData()
    form.set('adapter_id', adapterId)
    form.set('file', blob, fileName)
    const response = await fetch(`${this.root}/adapters`, {
      method: 'POST',
      headers: this.headers(this.auth()),
      body: form,
      signal: AbortSignal.timeout(120_000),
    })
    return this.registeredAdapter(response)
  }

  async deleteAdapter(adapterId: string, version?: string): Promise<void> {
    const response = await fetch(`${this.root}/adapters`, {
      method: 'DELETE',
      headers: this.headers({ 'content-type': 'application/json', ...this.auth() }),
      body: JSON.stringify({ adapter_id: adapterId, ...version ? { adapter_version: version } : {} }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw await responseError(response, this.config.password)
  }

  private async registeredAdapter(response: Response): Promise<string> {
    if (response.status === 404 || response.status === 405) {
      throw new BackendError(`deployment has no /v1/adapters route (HTTP ${response.status})`, 'ADAPTERS_UNSUPPORTED', response.status)
    }
    if (response.status === 413) {
      throw new BackendError(
        'HTTP 413: request body too large; Cloudflare-fronted endpoints cap uploads at 100 MB, so register adapters larger than that through the server address directly',
        'PAYLOAD_TOO_LARGE',
        413,
      )
    }
    if (!response.ok) throw await responseError(response, this.config.password)
    const body = await response.json() as { version?: string }
    if (!body.version) throw new BackendError('register response has no version', 'PROVIDER_PROTOCOL_ERROR')
    return body.version
  }

  /** The password as a bearer token, for routes that take no JSON body (multipart upload, list). */
  private auth(): Record<string, string> {
    return this.config.password ? { authorization: `Bearer ${this.config.password}` } : {}
  }
}
