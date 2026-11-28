// Routing-dispatch rules: when to pay for a route and when to keep the mount.
// A wrong "route" here costs a generation plus a cold prefix cache, and a wrong
// "keep" leaves the wrong capability installed, so both directions matter.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCardFile, resolveCard, unavailableCards, type CapabilityCard } from '../src/core/cards.ts'
import {
  applyRouteResult,
  clearedState,
  dispatchRoute,
  isExplicitSwitch,
  topicSimilarity,
  type SessionMountState,
} from '../src/core/dispatch.ts'

const cards = parseCardFile({
  version: 1,
  cards: [
    { id: 'svg', name: 'SVG', description: 'Draw vector graphics as SVG markup.', tags: ['svg', 'draw', '画图'], mount: { stateId: 's1' } },
    { id: 'tables', name: 'Tables', description: 'Format numbers as Markdown tables.', mount: { adapterId: 'a1' } },
    { id: 'disabled', name: 'Off', description: 'Disabled card.', mount: { stateId: 's1' }, enabled: false },
    { id: 'empty', name: 'Empty', description: 'Mounts nothing.', mount: {} },
  ],
})

const svg = cards.find(card => card.id === 'svg') as CapabilityCard

function dispatch(state: SessionMountState, text: string, policy = {}, available = ['svg', 'tables'], mountedCard?: CapabilityCard) {
  return dispatchRoute({
    state,
    policy,
    text,
    available,
    ...mountedCard === undefined ? {} : { mountedCard },
  })
}

test('a fresh session routes on the first message', () => {
  assert.deepEqual(dispatch({}, '画一个圆'), { trigger: 'first', route: true })
})

test('a mounted session keeps the mount for a related follow-up', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只在骑自行车的鹈鹕' }
  const result = dispatch(state, '再画一只在骑自行车的鹈鹕，但换成蓝色', {}, ['svg', 'tables'], svg)
  assert.equal(result.route, false)
  assert.equal(result.trigger, 'keep')
})

test('a topic change re-routes when the policy allows it', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只在骑自行车的鹈鹕' }
  const result = dispatch(state, '把上个季度的销售数据整理成表格，按地区分组统计', { onTopicShift: true }, ['svg', 'tables'], svg)
  assert.equal(result.route, true)
  assert.equal(result.trigger, 'topic-shift')
})

test('topic shift is off by default, so an unrelated follow-up still keeps the mount', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只在骑自行车的鹈鹕' }
  const result = dispatch(state, '把上个季度的销售数据整理成表格，按地区分组统计', {}, ['svg', 'tables'], svg)
  assert.equal(result.route, false)
})

test('an explicit request to switch always routes', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只鹈鹕' }
  const explicit = [
    '切换到表格能力',
    '换成画图模式',
    'switch to the tables capability',
    'change to a different adapter',
    'use the state capability',
  ]
  for (const text of explicit) {
    const result = dispatch(state, text)
    assert.equal(result.route, true, text)
    assert.equal(result.trigger, 'explicit', text)
  }
  // Edit instructions and plain mentions must not unmount a working capability.
  const notSwitches = ['画一只鹈鹕', '把颜色换成蓝色', '再画一只正方形', 'and then what?']
  for (const text of notSwitches) {
    assert.equal(isExplicitSwitch(text), false, text)
  }
})

test('a decline is sticky until something changes it', () => {
  const state: SessionMountState = { declined: true, routedOn: '你好' }
  assert.equal(dispatch(state, '今天天气怎么样').route, false)
  // An explicit request gets through.
  assert.equal(dispatch(state, '切换到画图能力').route, true)
})

test('a mount that vanished from the server re-routes', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只鹈鹕' }
  const result = dispatch(state, '再画一只', {}, ['tables'], svg)
  assert.equal(result.trigger, 'mount-unavailable')
  assert.equal(result.route, true)
})

test('a failed route retries on the next message', () => {
  assert.deepEqual(dispatch({ failed: true }, 'any'), { trigger: 'retry', route: true })
})

test('always routes even when a mount is present', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只鹈鹕' }
  assert.equal(dispatch(state, '再画一只', { always: true }).route, true)
})

test('refreshEvery re-routes after that many messages', () => {
  const state: SessionMountState = { cardId: 'svg', routedOn: '画一只鹈鹕', routes: 3 }
  assert.equal(dispatch(state, '再画一只', { refreshEvery: 3 }).route, true)
  assert.equal(dispatch({ ...state, routes: 1 }, '再画一只', { refreshEvery: 3 }).route, false)
})

test('topic similarity separates topics and keeps same-topic follow-ups together', () => {
  const inflated = 'draw a pelican riding a bicycle'
  assert.ok(topicSimilarity('draw another pelican on a bicycle', inflated) > 0.2)
  assert.ok(topicSimilarity('销售数据整理成表格按地区分组', '画一只在骑自行车的鹈鹕') < 0.05)
  assert.equal(topicSimilarity('', 'anything'), 0)
})

test('applying a route result records the choice, and a decline clears it', () => {
  const mounted = applyRouteResult({}, { card: svg, via: 'model', routedOn: '画一只鹈鹕' })
  assert.equal(mounted.cardId, 'svg')
  assert.equal(mounted.routedOn, '画一只鹈鹕')
  assert.equal(mounted.declined, undefined)

  const declined = applyRouteResult(mounted, { via: 'exit', routedOn: '你好' })
  assert.equal(declined.cardId, undefined)
  assert.equal(declined.declined, true)

  // A failure keeps the mount but flags a retry, so a router outage does not
  // silently unmount a working capability.
  const failed = applyRouteResult(mounted, { via: 'failed', routedOn: '再画一只' })
  assert.equal(failed.cardId, 'svg')
  assert.equal(failed.failed, true)
})

test('clearing a session drops the mount but keeps the message count', () => {
  const cleared = clearedState({ cardId: 'svg', routedOn: '画一只鹈鹕', routes: 4 })
  assert.equal(cleared.cardId, undefined)
  assert.equal(cleared.routes, 4)
})

test('card resolution reports exactly what is missing', () => {
  const both = parseCardFile({
    version: 1,
    cards: [{ id: 'c', name: 'C', description: 'd', mount: { stateId: 's9', adapterId: 'a9' } }],
  })[0]!
  const resolved = resolveCard(both, { stateIds: [], adapterIds: [] })
  assert.equal(resolved.status.kind, 'missing')
  assert.deepEqual(resolved.status.kind === 'missing' ? resolved.status.missing : [], ['state:s9', 'adapter:a9'])

  const partial = resolveCard(both, { stateIds: ['s9'], adapterIds: [] })
  assert.deepEqual(partial.status.kind === 'missing' ? partial.status.missing : [], ['adapter:a9'])
})

test('disabled and empty cards are reported, not offered', () => {
  const reasons = unavailableCards(cards.map(card => resolveCard(card, { stateIds: ['s1'], adapterIds: ['a1'] })))
  assert.deepEqual(reasons.map(entry => entry.id).sort(), ['disabled', 'empty'])
})
