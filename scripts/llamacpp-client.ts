// llama.cpp-compatible Generator, for probing with a GGUF build.
//
// This exists only for the routing probe and local experimentation: llama.cpp
// has no /v1/batch/completions and no request-level state/adapter mount, so it
// cannot run the mount flow. What it can do is answer the routing question —
// "given this catalog, what would the base model pick?" — which is exactly the
// part worth measuring before a GPU server is available.

import { responseError, splitAtStop, LoopGuard, type GenerateRequest, type GenerateResult, type Generator } from '../src/backend/generator.ts'

export interface LlamaCppConfig {
  readonly baseURL: string
  readonly model: string
  readonly password?: string
  readonly loopGuard?: boolean
}

export class LlamaCppClient implements Generator {
  private readonly config: LlamaCppConfig
  private readonly root: string

  constructor(config: LlamaCppConfig) {
    this.config = config
    this.root = new URL(config.baseURL.trim()).toString().replace(/\/+$/, '')
  }

  async generate(request: GenerateRequest, onDelta?: (text: string) => void): Promise<GenerateResult> {
    const controller = new AbortController()
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal
    const response = await fetch(`${this.root}/completion`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...this.config.password === undefined ? {} : { authorization: `Bearer ${this.config.password}` },
      },
      body: JSON.stringify({
        prompt: request.prompt,
        n_predict: request.maxTokens,
        temperature: request.sampling.temperature,
        top_k: request.sampling.topK,
        top_p: request.sampling.topP,
        presence_penalty: request.sampling.presencePenalty,
        frequency_penalty: request.sampling.frequencyPenalty,
        repeat_penalty: 1.0,
        stream: true,
        cache_prompt: true,
      }),
      signal,
    })
    if (!response.ok || response.body === null) throw await responseError(response, this.config.password)
    const state = { text: '', pending: '', guard: this.config.loopGuard === false ? undefined : new LoopGuard() }
    const stops = [...request.stops]
    let finish: GenerateResult['finish'] = 'unknown'
    let stop: string | undefined
    const decoder = new TextDecoder()
    let buffer = ''
    let stoppedEarly = false
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true })
        let newline: number
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim()
          buffer = buffer.slice(newline + 1)
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (data === '[DONE]') {
            finish = 'stop'
            continue
          }
          let parsed: { content?: string; stop?: boolean }
          try {
            parsed = JSON.parse(data) as { content?: string; stop?: boolean }
          } catch {
            continue
          }
          if (typeof parsed.content === 'string' && parsed.content !== '') {
            state.pending += parsed.content
            const split = splitAtStop(state.pending, stops)
            state.pending = split.tail
            if (split.safe !== '') {
              state.text += split.safe
              onDelta?.(split.safe)
            }
            if (split.stop !== undefined) {
              stop = split.stop
              finish = 'stop'
              stoppedEarly = true
              controller.abort()
              break
            }
            if (state.guard?.write(split.safe) === true) {
              finish = 'length'
              stoppedEarly = true
              controller.abort()
              break
            }
          }
          if (parsed.stop === true) finish = finish === 'unknown' ? 'stop' : finish
        }
        if (stoppedEarly) break
      }
      if (!stoppedEarly) decoder.decode()
    } catch (error) {
      if (!stoppedEarly && !request.signal?.aborted) throw error
      if (request.signal?.aborted && !stoppedEarly) return { text: '', finish: 'cancelled' }
    }
    if (!stoppedEarly && state.pending !== '') {
      state.text += state.pending
      onDelta?.(state.pending)
    }
    return { text: state.text, finish: finish === 'unknown' ? 'stop' : finish, ...stop === undefined ? {} : { stop } }
  }
}
