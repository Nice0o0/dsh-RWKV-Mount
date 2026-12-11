// A mock rwkv_lightning_cuda server: enough of the real HTTP surface to run the
// plugin end to end without a GPU.
//
// It implements the parts the plugin actually depends on and records every
// generation request so a test can assert which state/adapter was mounted:
//   GET  /v1/models              OpenAI-shaped model list
//   GET  /v1/state/list          uploaded initial states
//   GET  /v1/adapters            registered adapters
//   POST /v1/batch/completions   raw continuation, SSE or plain JSON
//
// The "model" is scripted: a request whose prompt matches a scripted trigger
// returns the scripted completion, so a test can drive routing and task steps
// independently. Anything unmatched echoes a short deterministic answer.
//
// Usage: node scripts/mock-lightning.ts [--port 8099]

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { parseArgs } from 'node:util'

export interface RecordedRequest {
  readonly contents: readonly string[]
  readonly stateId?: string
  readonly adapterId?: string
  readonly adapterScale?: number
  readonly adapterVersion?: string
  readonly maxTokens?: number
  readonly stream?: boolean
  readonly stopTokens?: readonly unknown[]
}

export interface MockScript {
  /** Substring that must appear in the prompt. Checked in order; first match wins. */
  readonly match: string
  /** Text to stream back. */
  readonly reply: string
  /** Emit the reply without a trailing stop, so the client's stop logic decides. */
  readonly noStop?: boolean
}

export interface MockOptions {
  readonly port?: number
  readonly states?: readonly string[]
  readonly adapters?: readonly string[]
  readonly scripts?: readonly MockScript[]
  /** Reply used when no script matches. */
  readonly fallback?: string
  /** Reject a mount the server does not know, the way the real server does. */
  readonly rejectUnknownMounts?: boolean
}

export interface MockHandle {
  readonly url: string
  readonly requests: RecordedRequest[]
  close(): Promise<void>
}

const DEFAULT_REPLY = 'Assistant: <think></think>mock answer'

export function scriptedReply(prompt: string, scripts: readonly MockScript[], fallback: string): { reply: string; noStop: boolean } {
  for (const script of scripts) {
    if (prompt.includes(script.match)) return { reply: script.reply, noStop: script.noStop === true }
  }
  return { reply: fallback, noStop: false }
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) })
  response.end(payload)
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

/** Splits a long reply into small SSE deltas, so streaming paths are exercised. */
function chunksOf(text: string): string[] {
  const parts: string[] = []
  for (let index = 0; index < text.length; index += 12) parts.push(text.slice(index, index + 12))
  return parts.length === 0 ? [''] : parts
}

export async function startMock(options: MockOptions = {}): Promise<MockHandle> {
  const requests: RecordedRequest[] = []
  const states = options.states ?? []
  const adapters = options.adapters ?? []
  const scripts = options.scripts ?? []
  const fallback = options.fallback ?? DEFAULT_REPLY
  const rejectUnknown = options.rejectUnknownMounts ?? false

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://mock')
    if (request.method === 'GET' && url.pathname === '/v1/models') {
      json(response, 200, {
        object: 'list',
        data: [{ id: 'mock-rwkv', object: 'model', owned_by: 'mock' }],
      })
      return
    }
    if (request.method === 'GET' && url.pathname === '/v1/state/list') {
      json(response, 200, {
        object: 'list',
        data: states.map(stateId => ({ state_id: stateId, original_filename: `${stateId}.pth`, size_bytes: 1024, layers: 32, heads: 64, head_size: 64 })),
      })
      return
    }
    if (request.method === 'GET' && url.pathname === '/v1/adapters') {
      json(response, 200, {
        data: adapters.map(id => ({ id, version: 'v1', manifest: { method: 'miss', rank: 16, scale: 1 } })),
      })
      return
    }
    if (request.method === 'POST' && url.pathname === '/v1/batch/completions') {
      let body: Record<string, unknown>
      try {
        body = JSON.parse(await readBody(request)) as Record<string, unknown>
      } catch {
        json(response, 400, { error: 'invalid JSON' })
        return
      }
      const contents = Array.isArray(body.contents) ? body.contents.filter((item): item is string => typeof item === 'string') : []
      if (contents.length === 0) {
        json(response, 400, { error: 'Empty prompts list' })
        return
      }
      const stateId = typeof body.state_id === 'string' ? body.state_id : undefined
      const adapterId = typeof body.adapter_id === 'string' ? body.adapter_id : undefined
      requests.push({
        contents,
        ...stateId === undefined ? {} : { stateId },
        ...adapterId === undefined ? {} : { adapterId },
        ...typeof body.adapter_scale === 'number' ? { adapterScale: body.adapter_scale } : {},
        ...typeof body.adapter_version === 'string' ? { adapterVersion: body.adapter_version } : {},
        ...typeof body.max_tokens === 'number' ? { maxTokens: body.max_tokens } : {},
        ...typeof body.stream === 'boolean' ? { stream: body.stream } : {},
        ...Array.isArray(body.stop_tokens) ? { stopTokens: body.stop_tokens } : {},
      })
      // The real server rejects an unknown adapter with 400 and silently accepts
      // an unknown state, which is the asymmetry that makes state a risk.
      if (rejectUnknown && adapterId !== undefined && !adapters.includes(adapterId)) {
        json(response, 400, { error: `unknown adapter ${adapterId}` })
        return
      }
      if (rejectUnknown && stateId !== undefined && !states.includes(stateId)) {
        json(response, 400, { error: `unknown state ${stateId}` })
        return
      }
      const { reply, noStop } = scriptedReply(contents[0] ?? '', scripts, fallback)
      if (body.stream !== true) {
        json(response, 200, {
          choices: [{ index: 0, message: { content: reply }, delta: { content: reply }, finish_reason: noStop ? 'length' : 'stop' }],
          usage: { prompt_tokens: 100, completion_tokens: 10 },
        })
        return
      }
      response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      for (const part of chunksOf(reply)) {
        response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: part }, finish_reason: null }] })}\n\n`)
      }
      response.write(`data: ${JSON.stringify({
        choices: [{ index: 0, delta: {}, finish_reason: noStop ? 'length' : 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      })}\n\n`)
      response.write('data: [DONE]\n\n')
      response.end()
      return
    }
    json(response, 404, { error: `no route for ${request.method} ${url.pathname}` })
  })

  const port = options.port ?? 0
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  const actualPort = typeof address === 'object' && address !== null ? address.port : port
  return {
    url: `http://127.0.0.1:${actualPort}`,
    requests,
    close: () => new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) reject(error)
        else resolve()
      })
    }),
  }
}

// Run directly: a fixed port and one demo state/adapter so curl can poke it.
if (process.argv[1]?.endsWith('mock-lightning.ts') === true || process.argv[1]?.endsWith('mock-lightning.js') === true) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '8099' } } })
  const handle = await startMock({
    port: Number(values.port),
    states: ['mock-state-a', 'mock-state-b'],
    adapters: ['mock-adapter'],
    rejectUnknownMounts: false,
  })
  console.log(`mock rwkv_lightning listening on ${handle.url}`)
  console.log('states: mock-state-a, mock-state-b; adapters: mock-adapter')
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      void handle.close().then(() => process.exit(0))
    })
  }
}
