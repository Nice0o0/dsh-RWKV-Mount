// Where the settings page says the trace file goes.
//
// The path is a shape, not one session: DSH lays sessions out as
// `<sessionsRoot>/<workspace-slug>/<session-id>/rwkv-trace.jsonl`. Only the
// separators have to be right — a Windows root followed by POSIX slashes read as
// a broken path in the settings page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { sep } from 'node:path'
import { TraceLocation } from '../src/traces.ts'

const NATIVE_ROOT = ['C:', 'Users', 'x', '.dsh', 'sessions'].join(sep)

test('the placeholder path uses the platform separator throughout', () => {
  const described = new TraceLocation(undefined, NATIVE_ROOT).describe()
  assert.doesNotMatch(described, /\\\//, `mixed separators: ${described}`)
  assert.ok(described.includes(`<工作区>${sep}<会话>`), described)
  assert.ok(described.endsWith('rwkv-trace.jsonl'), described)
})

test('the home directory is abbreviated', () => {
  const root = [homedir(), '.dsh', 'sessions'].join(sep)
  const described = new TraceLocation(undefined, root).describe()
  assert.ok(described.startsWith('~'), described)
  assert.ok(!described.startsWith(homedir()), described)
})

test('a custom directory is shown as given', () => {
  assert.equal(new TraceLocation('G:/my/traces').describe(), 'G:/my/traces')
  // Blank is not a custom directory: it falls back to the session tree.
  const blank = new TraceLocation('   ', NATIVE_ROOT).describe()
  assert.ok(blank.includes('rwkv-trace.jsonl'), blank)
})
