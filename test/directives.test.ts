// Directives in the chat message: the user names the artifact instead of asking
// the router to guess. Parsing is pure, so every form is checked here.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DIRECTIVE_HELP, directiveMount, parseDirectives } from '../src/core/directives.ts'

test('a plain message has no directives and is unchanged', () => {
  const parsed = parseDirectives('画一只猫')
  assert.deepEqual(parsed.directives, [])
  assert.equal(parsed.text, '画一只猫')
  assert.equal(directiveMount(parsed.directives), undefined)
})

test('@mount picks a card and is stripped from the text', () => {
  const parsed = parseDirectives('@mount:svg-graphics 画一只猫')
  assert.equal(parsed.text, '画一只猫')
  assert.deepEqual(parsed.directives, [{ kind: 'card', id: 'svg-graphics' }])
  assert.deepEqual(directiveMount(parsed.directives), { none: false, cardId: 'svg-graphics' })
})

test('@state and @adapter can be combined', () => {
  const parsed = parseDirectives('@state:state-01a2 @adapter:svg-final 画个圆')
  assert.equal(parsed.text, '画个圆')
  assert.deepEqual(directiveMount(parsed.directives), {
    none: false,
    stateId: 'state-01a2',
    adapterId: 'svg-final',
  })
})

test('@scale alone changes only the scale', () => {
  const parsed = parseDirectives('@mount:svg-graphics @scale:0.3 画个圆')
  assert.deepEqual(directiveMount(parsed.directives), { none: false, cardId: 'svg-graphics', adapterScale: 0.3 })
})

test('@unmount mounts nothing for this message', () => {
  const parsed = parseDirectives('@unmount 帮我算一下 2+2')
  assert.equal(parsed.text, '帮我算一下 2+2')
  assert.deepEqual(directiveMount(parsed.directives), { none: true })
})

test('an empty @state: asks to clear the state', () => {
  // `@state:` with nothing after the colon is an explicit clear, not a no-op.
  const parsed = parseDirectives('@state: 画个圆')
  assert.deepEqual(parsed.directives, [{ kind: 'state', id: undefined }])
  assert.deepEqual(directiveMount(parsed.directives), { none: false, stateId: '' })
})

test('a directive mid-sentence is left alone as prose', () => {
  // Only the leading run is scanned: an `@state:` later in the text is more likely
  // prose than an instruction, and eating it would corrupt the message.
  const parsed = parseDirectives('请参考 @state: 里的说明')
  assert.deepEqual(parsed.directives, [])
  assert.equal(parsed.text, '请参考 @state: 里的说明')
})

test('an unknown @keyword is not treated as a directive', () => {
  // DSH has its own `@path` references; the parser must not swallow them.
  const parsed = parseDirectives('@src/main.ts 读一下这个文件')
  assert.deepEqual(parsed.directives, [])
  assert.equal(parsed.text, '@src/main.ts 读一下这个文件')
})

test('a bad @scale is reported and ignored', () => {
  const parsed = parseDirectives('@scale:abc 画个圆')
  assert.equal(parsed.text, '画个圆')
  assert.equal(parsed.warnings.length, 1)
  assert.match(parsed.warnings[0]!, /@scale/)
  assert.deepEqual(directiveMount(parsed.directives), undefined)
})

test('@mount without a value is reported', () => {
  const parsed = parseDirectives('@mount 画个圆')
  assert.equal(parsed.text, '画个圆')
  assert.match(parsed.warnings[0]!, /@mount/)
})

test('the help table documents every keyword the parser accepts', () => {
  for (const keyword of ['mount', 'state', 'adapter', 'scale', 'unmount']) {
    assert.ok(DIRECTIVE_HELP.some(entry => entry.syntax.includes(`@${keyword}`)), keyword)
  }
})
