// Streams the WikiTables corpus (a 1.9 GB gzip'd JSON array) into markdown-table
// training rows, without ever holding the whole file in memory.
//
// Each table entry carries `tableData` — a 2-D array of cells with a `text`
// field — plus page/section titles. The row is built the way a user would ask
// for it: "Turn this into a Markdown table with a short conclusion" followed by
// the extracted cells as TSV, and the target is the rendered markdown table.
//
// The JSON is a single top-level array, so this walks the byte stream and
// decodes one `{...}` object at a time by brace matching (quotes and escapes
// respected), which keeps memory flat over 1.9 GB.
//
//   node scripts/build-tables-from-wikitables.ts \
//     --input /path/to/wikitables/tables.json.gz \
//     --out data/tables-real.jsonl --limit 20000

import { createReadStream, mkdirSync, writeFileSync } from 'node:fs'
import { createGunzip } from 'node:zlib'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import type { WireTool } from '../src/core/tools.ts'
import { renderPrompt, systemPrompt } from '../src/core/prompt.ts'
import { countTokens } from '../src/tokenizer.ts'

const { values } = parseArgs({
  options: {
    input: { type: 'string' },
    out: { type: 'string' },
    limit: { type: 'string', default: '20000' },
    'max-tokens': { type: 'string', default: '900' },
    'min-rows': { type: 'string', default: '3' },
    'max-rows': { type: 'string', default: '12' },
    'max-cols': { type: 'string', default: '7' },
  },
})
if (values.input === undefined || values.out === undefined) {
  console.error('usage: node scripts/build-tables-from-wikitables.ts --input <tables.json.gz> --out <jsonl>')
  process.exit(2)
}

const MAX_TOKENS = Number(values['max-tokens'])
const MIN_ROWS = Number(values['min-rows'])
const MAX_ROWS = Number(values['max-rows'])
const MAX_COLS = Number(values['max-cols'])
const LIMIT = Number(values.limit)

const CONTRACT = 'You answer data questions with a Markdown table followed by exactly one conclusion sentence. No preamble, no code fence.'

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

function block(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]*(\n[ \t]*)+/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
}

/** Cell text reduced to one clean line; wiki markup and citations removed. */
function cellText(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '/')
    .trim()
}

interface Table {
  readonly pgTitle?: unknown
  readonly sectionTitle?: unknown
  readonly tableData?: unknown
  readonly numHeaderRows?: unknown
}

interface Rendered {
  readonly tsv: string
  readonly markdown: string
  readonly rows: number
  readonly cols: number
  readonly header: readonly string[]
}

/**
 * Renders one wiki table to (TSV source, markdown target). Returns undefined when
 * the table is not a good training target: too small, too wide, ragged, or with
 * a row of empty headers that would teach the model to emit blank tables.
 */
function render(table: Table): Rendered | undefined {
  const data = table.tableData
  if (!Array.isArray(data) || data.length < MIN_ROWS) return undefined
  const headerRows = typeof table.numHeaderRows === 'number' ? Math.max(1, table.numHeaderRows) : 1
  if (data.length <= headerRows) return undefined
  const rawRows = data
    .filter((row): row is unknown[] => Array.isArray(row))
    .map(row => row.map(cell => cellText((cell as { text?: unknown } | null)?.text)))
  if (rawRows.length < MIN_ROWS) return undefined

  // Width is the mode column count: wiki tables often carry a stray spanning
  // cell that makes one row wider than the rest.
  const widthCount = new Map<number, number>()
  for (const row of rawRows) widthCount.set(row.length, (widthCount.get(row.length) ?? 0) + 1)
  const width = [...widthCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  if (width < 2 || width > MAX_COLS) return undefined

  const rows = rawRows
    .filter(row => row.length === width)
    .map(row => row.slice(0, width))
  if (rows.length < MIN_ROWS || rows.length > MAX_ROWS) return undefined

  // Header: the last header row. A header cell that is empty is acceptable only
  // when its whole column is empty too, which is a spanning spacer; otherwise the
  // table's real header lives outside `tableData` (many wiki tables put the first
  // data row where a header would be) and inventing `Column N` would teach the
  // model to emit meaningless headers.
  const headerRaw = rows.slice(0, headerRows).at(-1) ?? rows[0]!
  const bodyRows = rows.slice(headerRows)
  if (bodyRows.length < 2) return undefined
  const header = headerRaw.map((cell, index) => {
    if (cell !== '') return cell
    const columnHasData = bodyRows.some(row => (row[index] ?? '') !== '')
    return columnHasData ? '' : '\u0000'
  })
  // A blank header over a populated column is the failure case; drop the table.
  if (header.some(cell => cell === '')) return undefined
  // Columns with no data anywhere are spacers; drop them along with the header.
  const keepColumns = header.map(cell => cell !== '\u0000')
  const trimmedHeader = header.filter((_, index) => keepColumns[index]).map((cell, index) => cell === '\u0000' ? `Column ${index + 1}` : cell)
  const body = bodyRows.map(row => row.filter((_, index) => keepColumns[index]))
  const width2 = trimmedHeader.length
  if (width2 < 2) return undefined

  const tsv = [trimmedHeader.join('\t'), ...body.map(row => row.join('\t'))].join('\n')
  const divider = trimmedHeader.map(() => '---').join(' | ')
  const markdown = [
    `| ${trimmedHeader.join(' | ')} |`,
    `| ${divider} |`,
    ...body.map(row => `| ${row.join(' | ')} |`),
  ].join('\n')
  const headerFinal = trimmedHeader

  // The conclusion must describe a column that actually varies, and compare rows
  // by a label column that is not the number being aggregated — otherwise it reads
  // "1929 leads on 1929".
  const labelIndex = headerFinal.findIndex((_, index) =>
    body.filter(row => (row[index] ?? '') !== '' && Number.isNaN(Number((row[index] ?? '').replace(/[,$%]/g, '')))).length >= Math.ceil(body.length / 2))
  const numericIndex = headerFinal.findIndex((_, index) => {
    if (index === labelIndex) return false
    const values = body
      .map(row => (row[index] ?? '').replace(/[,$%]/g, ''))
      .filter(value => value !== '' && !Number.isNaN(Number(value)))
    if (values.length < Math.ceil(body.length / 2)) return false
    // Years are numbers, but aggregating them is nonsense: a column of election
    // years produced "the total across all rows is 19,545". A column that is
    // entirely plausible years is a label, not a measure.
    const years = values.filter(value => /^\d{4}$/.test(value) && Number(value) >= 1000 && Number(value) <= 2100)
    return years.length < values.length
  })
  let conclusion: string
  if (numericIndex >= 0 && labelIndex >= 0) {
    const parsed = body
      .map(row => ({ label: (row[labelIndex] ?? '').trim(), value: Number((row[numericIndex] ?? '').replace(/[,$%]/g, '')) }))
      .filter(row => Number.isFinite(row.value) && row.label !== '')
    const top = parsed.reduce<{ label: string; value: number } | undefined>(
      (best, row) => (best === undefined || row.value > best.value ? row : best), undefined)
    const total = parsed.reduce((sum, row) => sum + row.value, 0)
    conclusion = top === undefined
      ? `${headerFinal[numericIndex]} holds no usable numbers.`
      : `${top.label} has the highest ${headerFinal[numericIndex]} at ${top.value.toLocaleString('en-US')}; across all ${body.length} rows the total is ${total.toLocaleString('en-US')}.`
  } else if (numericIndex >= 0) {
    const values = body
      .map(row => Number((row[numericIndex] ?? '').replace(/[,$%]/g, '')))
      .filter(value => Number.isFinite(value))
    const total = values.reduce((sum, value) => sum + value, 0)
    conclusion = `Across ${body.length} rows, ${headerFinal[numericIndex]} totals ${total.toLocaleString('en-US')}.`
  } else {
    conclusion = `${body.length} rows are listed under ${headerFinal[labelIndex >= 0 ? labelIndex : 0]}.`
  }
  return { tsv, markdown: `${markdown}\n\n${conclusion}`, rows: body.length, cols: headerFinal.length, header: headerFinal }
}

const PROMPTS = [
  'Turn this data into a Markdown table with a short conclusion.\n',
  'Format the following as a Markdown table and add one conclusion sentence.\n',
  'Summarise these records as a Markdown table with a conclusion.\n',
]

/** Yields the top-level objects of a JSON array without loading the array. */
async function* topLevelObjects(stream: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new TextDecoder('utf-8')
  let depth = 0
  let inString = false
  let escaped = false
  let started = false
  let buffer = ''
  const scan = function* (text: string): Generator<string> {
    for (let index = 0; index < text.length; index++) {
      const char = text[index]!
      if (!started) {
        if (char === '{') {
          started = true
          depth = 1
          buffer = '{'
        }
        continue
      }
      buffer += char
      if (escaped) {
        escaped = false
        continue
      }
      if (char === '\\') {
        escaped = true
        continue
      }
      if (char === '"') {
        inString = !inString
        continue
      }
      if (inString) continue
      if (char === '{') depth++
      else if (char === '}') {
        depth--
        if (depth === 0) {
          yield buffer
          started = false
          buffer = ''
        }
      }
    }
  }
  for await (const chunk of stream) {
    yield* scan(decoder.decode(chunk, { stream: true }))
  }
  const tail = decoder.decode()
  if (tail !== '') yield* scan(tail)
}

const lines: string[] = []
const rejections = new Map<string, number>()
let seen = 0
let kept = 0

const rawStream = createReadStream(values.input)
const source = values.input.endsWith('.gz') ? rawStream.pipe(createGunzip()) : rawStream
for await (const raw of topLevelObjects(source)) {
  seen++
  let table: Table
  try {
    table = JSON.parse(raw) as Table
  } catch {
    rejections.set('bad json', (rejections.get('bad json') ?? 0) + 1)
    continue
  }
  const rendered = render(table)
  if (rendered === undefined) {
    rejections.set('unusable table', (rejections.get('unusable table') ?? 0) + 1)
    continue
  }
  const prompt = PROMPTS[kept % PROMPTS.length]!
  const head = renderPrompt([
    { role: 'system', text: SYSTEM },
    { role: 'user', text: prompt + rendered.tsv },
  ], { thinking: 'off', historyEmptyThink: true })
  const answer = ` ${block(rendered.markdown)}\n\n${EOS}`
  const tokens = countTokens(head) + countTokens(answer)
  if (tokens > MAX_TOKENS) {
    rejections.set('over token budget', (rejections.get('over token budget') ?? 0) + 1)
    continue
  }
  lines.push(JSON.stringify({ segments: [{ text: head, train: false }, { text: answer, train: true }] }))
  kept++
  if (kept >= LIMIT) break
  if (kept % 2000 === 0) process.stdout.write(`\rkept ${kept} / scanned ${seen}`)
}

mkdirSync(dirname(values.out), { recursive: true })
writeFileSync(values.out, `${lines.join('\n')}\n`)
console.log(`\nscanned ${seen} tables, kept ${kept} → ${values.out}`)
const sorted = [...rejections.entries()].sort((a, b) => b[1] - a[1])
for (const [reason, count] of sorted) console.log(`  ${reason.padEnd(22)} ${count}`)
