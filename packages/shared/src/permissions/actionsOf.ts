import { ACTION_TARGETS, type Action } from './actions.ts'

/**
 * A role's actions as stored, such as a membership's role_actions, as a set `can` reads. Names it doesn't know are
 * left out, so a role saved by a newer backend never grants an older app an action it would misread.
 */
const actionsOf = (stored: readonly string[]): ReadonlySet<Action> =>
  new Set(stored.filter((action): action is Action => action in ACTION_TARGETS))

export default actionsOf
