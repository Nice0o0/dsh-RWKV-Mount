// History-mode resolution shared by the settings schema and the adapter.
// Copied from dsh-rwkv-plugin's session-setup.ts, trimmed to what this plugin
// mounts: no worklist tool, no relay cards — the mount layer is the feature.

import {
  DEFAULT_ACTIVE_WORKLIST_BUDGET_TOKENS,
  DEFAULT_AUTOFOLD_BACKBONE_MAX_TOKENS,
  DEFAULT_AUTOFOLD_HARD_SLACK_TOKENS,
  DEFAULT_AUTOFOLD_KEEP_RECENT_PAIRS as AUTOFOLD_PAIRS,
  DEFAULT_BACKBONE_MAX_TOKENS,
  DEFAULT_KEEP_RECENT_PAIRS,
  DEFAULT_RELAY_BUDGET_TOKENS,
  DEFAULT_RELAY_CARD_MAX_TOKENS,
  DEFAULT_WORKLIST_BUDGET_TOKENS,
  DEFAULT_WORKLIST_EPOCH_TARGET_TOKENS,
  DEFAULT_WORKLIST_EXEMPT_RESULT_TOKENS,
  DEFAULT_WORKLIST_MIN_FOLD_TOKENS,
  type HistoryMode,
} from './defaults.ts'
import type { RelayOptions } from './relay.ts'
import { TODO_PLAN_TOOL, TODO_UPDATE_TOOL } from './todo-state.ts'
import type { WorklistOptions } from './worklist.ts'

export interface HistoryModeConfigInput {
  readonly historyMode?: HistoryMode
}

/** Options for `decideStep` matching the selected history mode. */
export function resolveHistoryModeConfig(input: HistoryModeConfigInput): {
  readonly relay?: RelayOptions
  readonly worklist?: WorklistOptions
} {
  if (input.historyMode === 'relay') {
    return { relay: { budgetTokens: DEFAULT_RELAY_BUDGET_TOKENS, cardMaxTokens: DEFAULT_RELAY_CARD_MAX_TOKENS } }
  }
  if (input.historyMode === 'auto-fold') {
    const budgetTokens = DEFAULT_WORKLIST_BUDGET_TOKENS
    return {
      worklist: {
        passive: true,
        systemGuidance: false,
        immediatePriorFold: true,
        inPlaceMask: true,
        backboneMaxTokens: DEFAULT_AUTOFOLD_BACKBONE_MAX_TOKENS,
        minFoldTokens: 0,
        budgetTokens,
        epochTargetTokens: DEFAULT_WORKLIST_EPOCH_TARGET_TOKENS,
        keepRecentPairs: AUTOFOLD_PAIRS,
        exemptResultTokens: DEFAULT_WORKLIST_EXEMPT_RESULT_TOKENS,
        hardCapTokens: budgetTokens + DEFAULT_AUTOFOLD_HARD_SLACK_TOKENS,
      },
    }
  }
  if (input.historyMode === 'worklist') {
    return {
      worklist: {
        minFoldTokens: DEFAULT_WORKLIST_MIN_FOLD_TOKENS,
        budgetTokens: DEFAULT_ACTIVE_WORKLIST_BUDGET_TOKENS,
        backboneMaxTokens: DEFAULT_BACKBONE_MAX_TOKENS,
        keepRecentPairs: DEFAULT_KEEP_RECENT_PAIRS,
      },
    }
  }
  return {}
}

/** Tools to hide from the catalog for the selected modes. */
export function buildExcludedTools(options: {
  readonly excludeTools?: readonly string[]
  readonly editMode?: string
  readonly worklist?: WorklistOptions
  readonly availableTools?: readonly string[]
}): string[] {
  return [
    ...(options.excludeTools ?? []),
    ...excludedToolsForEditMode(options.editMode, options.availableTools),
    ...(options.worklist === undefined || options.worklist.passive === true ? [TODO_PLAN_TOOL, TODO_UPDATE_TOOL] : []),
  ]
}

function excludedToolsForEditMode(editMode: string | undefined, availableTools?: readonly string[]): string[] {
  // line-edit replaces the literal `edit` with `edit_lines`; only hide `edit`
  // when `edit_lines` is actually registered, so selecting `line-edit` without
  // an `edit_lines` tool plugin does not strip all file editing.
  if (editMode !== 'line-edit') return []
  if (availableTools !== undefined && !availableTools.includes('edit_lines')) return []
  return ['edit']
}
