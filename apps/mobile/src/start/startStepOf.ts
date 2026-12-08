export type StartStep = 'loading' | 'name' | 'safety' | 'start' | 'app'

type Facts = {
  // The rows the decision needs are still being read from the phone's database
  loading: boolean
  name: string | null | undefined
  isManaged: boolean
  // Whether this phone has shown the account the safety reminder, undefined while it is read
  hasSeenSafety: boolean | undefined
  workspaceCount: number
}

/**
 * What someone sees before the app itself: their name first if their account has none, since everyone sees it
 * beside their messages, then their invites while they are in no workspace. A managed account's organisation sets
 * its name, so it is never asked. A managed account, such as a child's, is reminded how to stay safe before it can
 * send anything, as Google Play's Families policy asks.
 */
const startStepOf = ({ loading, name, isManaged, hasSeenSafety, workspaceCount }: Facts): StartStep => {
  if (loading) return 'loading'
  if (!name && !isManaged) return 'name'
  if (isManaged && hasSeenSafety === undefined) return 'loading'
  if (isManaged && !hasSeenSafety) return 'safety'
  if (workspaceCount === 0) return 'start'
  return 'app'
}

export default startStepOf
