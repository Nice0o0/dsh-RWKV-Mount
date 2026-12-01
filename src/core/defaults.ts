// Shared scalar and sampling defaults across the host plugin, headless CLI,
// pipeline teacher overlay, and browser settings UI. Kept free of Node and
// WASM imports so browser bundles can import directly without side effects.

export interface SamplingDefaults {
  readonly temperature: number
  readonly topK: number
  readonly topP: number
  readonly presencePenalty: number
  readonly frequencyPenalty: number
  readonly penaltyDecay: number
}

export const AGENT_FAST_SAMPLING: SamplingDefaults = {
  temperature: 0.35,
  topK: 65536,
  topP: 0.85,
  presencePenalty: 0.5,
  frequencyPenalty: 0.2,
  penaltyDecay: 0.996,
}

export type EditMode = 'tolerant' | 'line-edit' | 'literal'
export type HistoryMode = 'auto-fold' | 'full' | 'relay' | 'worklist'

export const DEFAULT_EDIT_MODE: EditMode = 'tolerant'
export const DEFAULT_HISTORY_MODE: HistoryMode = 'auto-fold'

export const DEFAULT_MAX_STEPS = 15
export const DEFAULT_MAX_CONSECUTIVE_FAILURES = 2
export const DEFAULT_PROTOCOL_RETRIES = 2
export const DEFAULT_DECISION_MAX_TOKENS = 4096
export const DEFAULT_ANSWER_MAX_TOKENS = 4096
/**
 * Rejected tool calls (unknown name, duplicate, blocked) tolerated in one
 * request before the harness forces an answer.
 *
 * The router sets this to 0. Routing offers exactly one tool, so any other
 * name is unresolvable: RWKV's retries only wander through near-synonyms
 * (`search` → `search_tool` → `search_web`) and each one costs a generation.
 * Session-6bee2fe2 spent seven generations on one request that way.
 */
export const DEFAULT_BLOCKED_RETRIES = 3

export const DEFAULT_RELAY_BUDGET_TOKENS = 8000
export const DEFAULT_RELAY_CARD_MAX_TOKENS = 768

export const DEFAULT_WORKLIST_MIN_FOLD_TOKENS = 8000
export const DEFAULT_ACTIVE_WORKLIST_BUDGET_TOKENS = 12000
export const DEFAULT_WORKLIST_BUDGET_TOKENS = 13500
export const DEFAULT_WORKLIST_EPOCH_TARGET_TOKENS = 9000
export const DEFAULT_WORKLIST_EXEMPT_RESULT_TOKENS = 250
export const DEFAULT_WORKLIST_HARD_SLACK_TOKENS = 3000
export const DEFAULT_AUTOFOLD_HARD_SLACK_TOKENS = 1000
export const DEFAULT_AUTOFOLD_HARD_CAP_TOKENS = 14500
export const DEFAULT_BACKBONE_MAX_TOKENS = 5000
export const DEFAULT_AUTOFOLD_BACKBONE_MAX_TOKENS = 2000
export const DEFAULT_KEEP_RECENT_PAIRS = 2
export const DEFAULT_AUTOFOLD_KEEP_RECENT_PAIRS = 3

/**
 * Search calls allowed in one user turn before the search tools are withdrawn.
 *
 * The duplicate gate keys on the exact arguments, which is right for `read` or
 * `edit`: the same call twice means the same file. It is useless for retrieval,
 * because RWKV rewords the query every time — each retry is a new key, so
 * nothing ever looks repeated. Observed on 2.9B: the user asked "你可以调用工具
 * 吗", the base model searched four times with four different queries, and since
 * auto-fold archives earlier tool pairs it never saw the results it had already
 * fetched, so it searched again.
 *
 * Two leaves room for a real task (search, then refine with what came back).
 * Past that the model is inventing new words rather than learning anything.
 */
export const DEFAULT_SEARCH_CALL_BUDGET = 2

/** Tool names that make a retrieval call; each budget applies per turn. */
export const SEARCH_TOOLS: ReadonlySet<string> = new Set(['web_search', 'web_fetch'])

export const FOLDED_OUTPUT_MARKER = '[Old '
