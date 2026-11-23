import { selectTasksAsked, selectTasksSent } from '@jalwa/client/queries/selectTasks'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The tasks asked of the person and the linked accounts they look after, and those they sent, in a workspace. Open
 * ones first, then the soonest due.
 */
const useTasks = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const { data: asked, isLoading } = useQuery(selectTasksAsked(db, { userId, workspaceId }))
  const { data: sent } = useQuery(selectTasksSent(db, { userId, workspaceId }))
  return { asked, sent, isLoading }
}

export default useTasks
