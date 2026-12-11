// Builds a capability corpus from a real text→SVG dataset instead of a template.
//
// The earlier corpus was 55 hand-written shapes repeated 300 times, which the
// model memorised: loss fell to 0.07 while the artifact answered "2+2?" with an
// SVG document. A capability has to see enough variety that the only thing left
// to learn is the mapping from words to shapes.
//
// Source: nyuuzyou/svgrepo (CC0 / MIT / Apache / PD subsets), whose rows carry a
// human `title` and the original `svg_content`. Rows are filtered for the things
// that make an SVG a bad training target:
//   * longer than the context budget (they truncate mid-document);
//   * containing blank lines (RWKV reads a blank line as end-of-block);
//   * not starting with a single <svg> element;
//   * carrying raster images, scripts, or foreign namespaces;
//   * missing a usable title.
//
// The System block and the answer terminator come from the same code the plugin
// uses, so the trained bytes match the inference bytes.
//
//   node scripts/build-corpus-from-dataset.ts \
//     --input /path/to/svgrepo/MIT.jsonl.zst \
//     --out data/svg-real.jsonl --limit 20000

import { createReadStream, mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { dirname } from 'node:path'
import { createZstdDecompress } from 'node:zlib'
import { parseArgs } from 'node:util'
import type { WireTool } from '../src/core/tools.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'
import { countTokens } from '../src/tokenizer.ts'

const { values } = parseArgs({
  options: {
    input: { type: 'string' },
    out: { type: 'string' },
    limit: { type: 'string', default: '20000' },
    'max-chars': { type: 'string', default: '1800' },
    'min-chars': { type: 'string', default: '120' },
    /**
     * Hard token cap per row. `rwkv_miss_tune` refuses a row that exceeds `--ctx`
     * ("truncation forbidden") and aborts the whole run, so this has to be exact
     * rather than estimated from character count — the world tokenizer averages
     * about 1.2 tokens per character, so an 1800-char cap silently produced rows
     * well past ctx=1024.
     */
    'max-tokens': { type: 'string', default: '900' },
    contract: { type: 'string' },
    'template': { type: 'string', default: 'Draw {title}.' },
    plain: { type: 'boolean', default: false },
  },
})
if (values.input === undefined || values.out === undefined) {
  console.error('usage: node scripts/build-corpus-from-dataset.ts --input <jsonl.zst> --out <jsonl> [--limit 20000]')
  process.exit(2)
}

const CONTRACT = values.contract
  ?? 'You write SVG markup. Reply with one complete <svg> element and nothing else: no prose, no Markdown fence, no explanation.'
const MAX_CHARS = Number(values['max-chars'])
const MIN_CHARS = Number(values['min-chars'])
const MAX_TOKENS = Number(values['max-tokens'])
const LIMIT = Number(values.limit)

/** Prompt templates, cycled so the corpus is not one fixed sentence. */
const TEMPLATES = [
  values.template ?? 'Draw {title}.',
  'Create an SVG icon of {title}.',
  'Make an SVG illustration of {title}.',
  'Generate SVG markup for {title}.',
  'Draw a simple icon representing {title}.',
]

const EXIT_TOOL: WireTool = {
  name: 'no_tool',
  description: 'Indicate that none of the offered tools is needed. Put a brief, complete user-facing response in reason; it becomes the final reply.',
  arguments: '{"reason":"brief complete user-facing response"}',
  dshName: 'no_tool',
  schema: {},
  native: true,
  toDsh: args => args,
  fromDsh: args => args,
}

const SYSTEM = systemPrompt([EXIT_TOOL], 'off', CONTRACT)
const EOS = '\u0000'

/** Collapses blank lines inside a block; a blank line ends an RWKV block. */
function block(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]*(\n[ \t]*)+/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
}

interface Rejection {
  readonly reason: string
}

/**
 * Normalises an SVG from the dataset, or explains why it is unusable.
 *
 * The rewrites are the ones that make the target trainable without changing what
 * the document draws: strip the XML prologue, comments and `<title>`/`<desc>`
 * (which duplicate the prompt), and collapse whitespace between elements. The
 * model is then asked to produce one compact line, which is also what keeps the
 * corpus inside the context budget.
 */
function normalizeSvg(raw: string, maxChars: number, minChars: number): { svg: string } | Rejection {
  let svg = raw.trim()
  if (svg === '') return { reason: 'empty' }
  // Explicitly reject documents a language model cannot reproduce usefully.
  if (/<image\b/i.test(svg)) return { reason: 'raster image' }
  if (/<script\b/i.test(svg)) return { reason: 'script' }
  if (/<foreignObject\b/i.test(svg)) return { reason: 'foreignObject' }
  svg = svg.replace(/<\?xml[^>]*\?>/g, '')
  svg = svg.replace(/<!--[\s\S]*?-->/g, '')
  svg = svg.replace(/<!DOCTYPE[^>]*>/gi, '')
  svg = svg.replace(/<(title|desc)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  if (!/^<svg\b/i.test(svg)) return { reason: 'not a bare svg element' }
  if (!/<\/svg>\s*$/i.test(svg)) return { reason: 'unclosed svg' }
  // Collapse whitespace that carries no meaning in SVG markup.
  svg = svg.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim()
  if ((svg.match(/<svg\b/gi) ?? []).length !== 1) return { reason: 'multiple svg roots' }
  // Every attribute must be `name="value"`. Strip the element name, then remove
  // each well-formed pair; anything left over means malformed markup. A regex
  // looking for `word word=` would also match the tag name itself.
  for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
    if (((tag.match(/"/g) ?? []).length) % 2 !== 0) return { reason: 'malformed attributes' }
    const inner = tag.replace(/^<[a-zA-Z][a-zA-Z0-9-]*/, '').replace(/\/?>$/, '')
    const leftover = inner
      .replace(/[a-zA-Z_:][a-zA-Z0-9_:.-]*\s*=\s*"[^"]*"/g, '')
      .replace(/\s+/g, '')
    if (leftover !== '') return { reason: 'malformed attributes' }
  }
  if (svg.length < minChars) return { reason: 'too short' }
  if (svg.length > maxChars) return { reason: 'too long' }
  return { svg }
}

/** A human-readable title, or undefined when it cannot form a prompt. */
function cleanTitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const title = raw.replace(/\s+/g, ' ').trim()
  if (title.length < 2 || title.length > 80) return undefined
  // Titles that are file names or all digits make poor prompts.
  if (/^\d+$/.test(title)) return undefined
  return title
}

function openLines(path: string): AsyncIterable<string> {
  const stream = createReadStream(path)
  if (!path.endsWith('.zst')) return createInterface({ input: stream, crlfDelay: Infinity })
  // Node 22+ ships a zstd stream; the dataset files are `.jsonl.zst`.
  const decompressed = stream.pipe(createZstdDecompress())
  return createInterface({ input: decompressed, crlfDelay: Infinity })
}

const lines: string[] = []
const rejections = new Map<string, number>()
let seen = 0
let kept = 0

for await (const line of openLines(values.input)) {
  if (line.trim() === '') continue
  seen++
  let row: { title?: unknown; svg_content?: unknown }
  try {
    row = JSON.parse(line) as { title?: unknown; svg_content?: unknown }
  } catch {
    rejections.set('bad json', (rejections.get('bad json') ?? 0) + 1)
    continue
  }
  const title = cleanTitle(row.title)
  if (title === undefined) {
    rejections.set('unusable title', (rejections.get('unusable title') ?? 0) + 1)
    continue
  }
  if (typeof row.svg_content !== 'string') {
    rejections.set('no svg', (rejections.get('no svg') ?? 0) + 1)
    continue
  }
  const normalized = normalizeSvg(row.svg_content, MAX_CHARS, MIN_CHARS)
  if ('reason' in normalized) {
    rejections.set(normalized.reason, (rejections.get(normalized.reason) ?? 0) + 1)
    continue
  }
  const template = TEMPLATES[kept % TEMPLATES.length]!
  const user = template.replace('{title}', () => title)
  const head = renderPrompt([
    { role: 'system', text: SYSTEM },
    { role: 'user', text: user },
  ], { thinking: 'off', historyEmptyThink: true })
  // Space after "Assistant:" belongs to the trained segment; the blank line plus
  // EOS stops the model from continuing into the next turn.
  const answer = ` ${block(normalized.svg)}\n\n${EOS}`
  // Exact token count: the trainer aborts the whole run on one over-long row.
  const tokens = countTokens(head) + countTokens(answer)
  if (tokens > MAX_TOKENS) {
    rejections.set('over token budget', (rejections.get('over token budget') ?? 0) + 1)
    continue
  }
  lines.push(values.plain === true
    ? JSON.stringify({ text: `${head}${answer}` })
    : JSON.stringify({ segments: [{ text: head, train: false }, { text: answer, train: true }] }))
  kept++
  if (kept >= LIMIT) break
}

mkdirSync(dirname(values.out), { recursive: true })
writeFileSync(values.out, `${lines.join('\n')}\n`)

console.log(`read ${seen} rows, kept ${kept} → ${values.out}`)
console.log(`system block: ${SYSTEM.length} chars`)
const sorted = [...rejections.entries()].sort((a, b) => b[1] - a[1])
if (sorted.length > 0) {
  console.log('rejections:')
  for (const [reason, count] of sorted) console.log(`  ${reason.padEnd(24)} ${count}`)
}
