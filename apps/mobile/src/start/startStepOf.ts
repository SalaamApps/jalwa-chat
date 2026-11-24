export type StartStep = 'loading' | 'name' | 'start' | 'app'

type Facts = {
  // The rows the decision needs are still being read from the phone's database
  loading: boolean
  name: string | null | undefined
  isManaged: boolean
  workspaceCount: number
}

/**
 * What someone sees before the app itself: their name first if their account has none, since everyone sees it
 * beside their messages, then their invites while they are in no workspace. A managed account's organisation sets
 * its name, so it is never asked.
 */
const startStepOf = ({ loading, name, isManaged, workspaceCount }: Facts): StartStep => {
  if (loading) return 'loading'
  if (!name && !isManaged) return 'name'
  if (workspaceCount === 0) return 'start'
  return 'app'
}

export default startStepOf
