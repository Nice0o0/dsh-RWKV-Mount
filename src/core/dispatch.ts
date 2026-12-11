// Per-session mount dispatch: when to route, what is currently mounted, and
// when a topic change invalidates the mount.
//
// Routing costs one extra generation on the bare base model, and switching the
// mount invalidates the server's prefix cache for the session, so the default is
// "route once per session and keep it". A topic change re-routes, and the
// signals for that are deliberately narrow, because a false re-route is paid for
// twice (a wasted route plus a cold prefix cache).
//
// Pure module: inputs in, decision out, no clock and no I/O, so every rule is
// testable.

import type { CapabilityCard } from './cards.ts'

export type RouteTrigger =
  /** No mount has been chosen yet for this session. */
  | 'first'
  /** The session's mount was explicitly cleared. */
  | 'cleared'
  /** The user asked, in so many words, to switch capability. */
  | 'explicit'
  /** The new message shares too little with the mounted capability's topic. */
  | 'topic-shift'
  /** The mounted capability disappeared from the server or the catalog. */
  | 'mount-unavailable'
  /** A previous route failed; retry once the backend is reachable again. */
  | 'retry'
  /** Keep the current mount. */
  | 'keep'

export interface SessionMountState {
  /** Card id currently mounted; absent means the bare base model. */
  readonly cardId?: string
  /** The user message that drove the last route, used for topic-shift detection. */
  readonly routedOn?: string
  /** The last route declined on purpose, so this is a sticky "no capability" choice. */
  readonly declined?: boolean
  /** The last route failed (backend error), so it is worth retrying. */
  readonly failed?: boolean
  /** How many times this session has routed. */
  readonly routes?: number
  /** How many messages have been kept since the last route decision. */
  readonly messagesSinceRoute?: number
}

export interface RoutePolicy {
  /**
   * Route every user message instead of keeping the mount. Costs one extra
   * generation per message and a cold prefix cache whenever the choice changes.
   */
  readonly always?: boolean
  /**
   * Re-route when the new message looks like a different topic. Off by default:
   * the check is lexical and RWKV tasks are usually multi-message.
   */
  readonly onTopicShift?: boolean
  /**
   * Jaccard similarity of content bigrams below which a message counts as a new
   * topic. 0.05 keeps follow-ups ("now do the same for March") on the mount
   * while a genuinely unrelated request falls below it.
   */
  readonly topicShiftThreshold?: number
  /** Route again after this many messages when `refreshEver` is set; 0 disables. */
  readonly refreshEvery?: number
}

export const DEFAULT_ROUTE_POLICY: Required<Pick<RoutePolicy, 'topicShiftThreshold'>> & RoutePolicy = {
  topicShiftThreshold: 0.05,
}

/**
 * Phrases that explicitly ask to change capability. Each pattern requires a
 * capability keyword near the switch verb: "换成蓝色" (change it to blue) is an
 * edit instruction, not a request to install a different adapter, and treating
 * it as one would unmount a working capability mid-task.
 */
const CAPABILITY_WORD = '(?:能力|模式|adapter|state|mode|capability)'
const EXPLICIT_SWITCH = [
  // English: "switch to the tables capability", "change to a different adapter".
  new RegExp(`(?:switch|change|swap)\\s+(?:to|into)\\s+[^\\n]{0,40}?${CAPABILITY_WORD}`, 'i'),
  new RegExp(`(?:use|mount|load)\\s+(?:the\\s+)?${CAPABILITY_WORD}`, 'i'),
  // Chinese: the switch verb and the capability word must be close, so
  // "换成蓝色" does not count.
  new RegExp(`(?:换成|切换到|改用|换上|挂载|挂上)[^\\n]{0,24}?${CAPABILITY_WORD}`),
]

export function isExplicitSwitch(text: string): boolean {
  return EXPLICIT_SWITCH.some(pattern => pattern.test(text))
}

// Words too common to carry topic meaning. Kept small: an aggressive list
// makes every Chinese message look alike.
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'this', 'that', 'these', 'those', 'is', 'are', 'was', 'were',
  'be', 'been', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'as', 'it', 'its', 'you', 'your', 'i',
  'we', 'they', 'he', 'she', 'please', 'can', 'could', 'would', 'should', 'will', 'do', 'does', 'did', 'have', 'has',
  '的', '了', '是', '在', '和', '与', '或', '我', '你', '他', '她', '它', '这', '那', '请', '把', '给', '用', '一个',
])

/** CJK characters carry meaning individually; Latin words are lowercased and split. */
function contentTokens(text: string): string[] {
  const tokens: string[] = []
  const latin = text.toLowerCase().match(/[a-z0-9_]{2,}/g) ?? []
  for (const word of latin) {
    if (!STOPWORDS.has(word)) tokens.push(word)
  }
  // CJK: emit character bigrams, which is what distinguishes topics in Chinese
  // short of full segmentation.
  const cjk = text.match(/[\u4e00-\u9fff]+/g) ?? []
  for (const run of cjk) {
    if (run.length === 1) {
      if (!STOPWORDS.has(run)) tokens.push(run)
      continue
    }
    for (let index = 0; index + 1 < run.length; index++) tokens.push(run.slice(index, index + 2))
  }
  return tokens
}

/** Jaccard similarity over content-token sets; 0 when either side is empty. */
export function topicSimilarity(left: string, right: string): number {
  const a = new Set(contentTokens(left))
  const b = new Set(contentTokens(right))
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const token of a) {
    if (b.has(token)) shared++
  }
  return shared / (a.size + b.size - shared)
}

/**
 * Messages too short or too formulaic to carry a capability request.
 *
 * 2.9B routes a bare acknowledgement to whatever capability it saw first in the
 * list: 「好的」came back as `svg-graphics` with the reason "the user asks to draw
 * a picture", at every temperature, in a single generation. No prompt wording
 * fixes that — the input simply contains nothing to route on, and asking a model
 * to classify emptiness invites a guess.
 *
 * So this declines before spending a generation. It is deliberately narrow: only
 * a short message whose *entire* content is filler matches. Anything with a real
 * noun goes to the model.
 */
const FILLER = new Set([
  // Chinese acknowledgements and connectives.
  '好的', '好', '好呀', '好吧', '嗯', '嗯嗯', '哦', '喔', '行', '可以', '谢谢', '多谢', '感谢',
  '明白了', '明白', '知道了', '懂了', '收到', '对的', '是的', '没错', '继续', '然后呢',
  '你好', '您好', '在吗', '在不在', '嗨', '哈喽', '早', '早安', '晚安',
  '没事', '没关系', '不客气', '辛苦了', '再见', '拜拜',
  // English equivalents.
  'ok', 'okay', 'k', 'thanks', 'thank you', 'thx', 'ty', 'yes', 'no', 'yeah', 'yep', 'nope',
  'hi', 'hello', 'hey', 'sure', 'got it', 'i see', 'cool', 'nice', 'great', 'good',
  'bye', 'goodbye', 'continue', 'go on', 'and', 'then',
])

export function isFillerMessage(text: string): boolean {
  // Normalise punctuation and spacing so "好的！" and "OK." match their bare forms.
  const normalised = text
    .toLowerCase()
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[!-/:-@[-`{-~\u3001-\u303f\uff01-\uff5e…—－]/g, '')
    .trim()
  if (normalised === '') return true
  // A capability request carries a noun or a verb; filler does not exceed a few
  // characters once punctuation is gone.
  if (normalised.length > 12) return false
  if (FILLER.has(normalised)) return true
  // Repeated filler ("ok ok ok", "嗯嗯嗯"): every segment, and every character run
  // inside a segment, must itself be filler. Chinese has no spaces, so splitting
  // on whitespace alone misses "嗯嗯嗯" — it also has to be peeled apart.
  return normalised.split(' ').every(segment =>
    FILLER.has(segment) || [...segment].every(char => FILLER.has(char)))
}

/**
 * DSH's own context notes arrive inside the same user message as the user's words:
 * a `<system-reminder>` block carrying the working directory, the file policy and
 * the harness checkout path. Feeding that to the router made it read the paths as
 * the task — a bare greeting whose message carried `E:\…\app.asar\dsh\` was routed
 * to the SVG capability with the reason "the user asks to draw a diagram of the
 * file system". Only the words outside the reminder are the task.
 */
const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g

/** The user's own words from a message: runtime notes and tag-only padding removed. */
export function userWords(text: string): string {
  return text
    .replace(SYSTEM_REMINDER, '')
    // An unterminated reminder swallows the rest of the message.
    .replace(/<system-reminder>[\s\S]*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface DispatchInput {
  readonly state: SessionMountState
  readonly policy: RoutePolicy
  /** The new user message. */
  readonly text: string
  /** Card ids that can be mounted right now. */
  readonly available: readonly string[]
  readonly mountedCard?: CapabilityCard
}

export interface DispatchResult {
  readonly trigger: RouteTrigger
  /** Whether the routing generation should run. */
  readonly route: boolean
}

/**
 * Decides whether this message needs a route. Order matters: an unavailable
 * mount always re-routes, an explicit request always re-routes, and the sticky
 * "no capability" decline is only reconsidered on an explicit request, a topic
 * shift, or `always`.
 */
export function dispatchRoute(input: DispatchInput): DispatchResult {
  const { state, policy, text, available, mountedCard } = input
  if (state.failed === true) return { trigger: 'retry', route: true }
  if (state.cardId !== undefined && !available.includes(state.cardId)) {
    return { trigger: 'mount-unavailable', route: true }
  }
  if (policy.always === true) return { trigger: state.cardId === undefined ? 'first' : 'explicit', route: true }
  if (isExplicitSwitch(text)) return { trigger: 'explicit', route: true }
  if (state.cardId === undefined && state.declined !== true) {
    // Nothing chosen yet (fresh session, or the mount was cleared).
    return { trigger: state.routedOn === undefined ? 'first' : 'cleared', route: true }
  }
  const every = policy.refreshEvery ?? 0
  const sinceRoute = state.messagesSinceRoute ?? state.routes ?? 0
  if (every > 0 && sinceRoute >= every) return { trigger: 'retry', route: true }
  if (policy.onTopicShift === true && state.routedOn !== undefined) {
    const threshold = policy.topicShiftThreshold ?? DEFAULT_ROUTE_POLICY.topicShiftThreshold!
    // Compare the new message against the capability's own topic vocabulary as
    // well as the message that chose it: a follow-up still shares terms with the
    // capability even when it shares none with the previous message.
    const topic = mountedCard === undefined
      ? state.routedOn
      : `${state.routedOn} ${mountedCard.name} ${mountedCard.description} ${(mountedCard.tags ?? []).join(' ')}`
    if (topicSimilarity(text, topic) < threshold) return { trigger: 'topic-shift', route: true }
  }
  return { trigger: 'keep', route: false }
}

/** Folds a route outcome into the session state. */
export function applyRouteResult(
  previous: SessionMountState,
  decision: { readonly card?: CapabilityCard; readonly via: string; readonly routedOn: string },
): SessionMountState {
  const routes = (previous.routes ?? 0) + 1
  if (decision.via === 'failed') {
    // Keep whatever is mounted and let the next message retry.
    return { ...previous, routedOn: decision.routedOn, routes, messagesSinceRoute: 0, failed: true }
  }
  if (decision.card === undefined) {
    return { routedOn: decision.routedOn, declined: true, routes, messagesSinceRoute: 0 }
  }
  return { cardId: decision.card.id, routedOn: decision.routedOn, routes, messagesSinceRoute: 0 }
}

/** Records a message that kept the existing mount (or sticky decline) without re-routing. */
export function recordKeptMessage(previous: SessionMountState): SessionMountState {
  return { ...previous, messagesSinceRoute: (previous.messagesSinceRoute ?? 0) + 1 }
}

/** The state after an explicit clear, so the next message routes again. */
export function clearedState(previous: SessionMountState): SessionMountState {
  return { routedOn: previous.routedOn, routes: previous.routes }
}
