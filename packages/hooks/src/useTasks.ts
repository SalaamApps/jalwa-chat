import { selectTasksAsked, selectTasksSent } from '@jalwa/client/queries/selectTasks'
import { TaskSort } from '@jalwa/shared/preferences'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The tasks asked of the person and the linked accounts they look after, and those they sent, in a workspace. Open
 * ones first, then the soonest due, or the newest when asked.
 */
const useTasks = ({
  userId,
  workspaceId,
  sort = TaskSort.due,
}: {
  userId: string
  workspaceId: string
  sort?: TaskSort
}) => {
  const db = useClientDatabase()
  const askedQuery = useQuery(selectTasksAsked(db, { userId, workspaceId, sort }))
  const sentQuery = useQuery(selectTasksSent(db, { userId, workspaceId, sort }))
  // useQuery keeps the last rows while a changed query runs, which for another person or workspace are not theirs
  const isSwitching = askedQuery.fetchReason === 'settings-changed' || sentQuery.fetchReason === 'settings-changed'
  return {
    asked: isSwitching ? [] : askedQuery.data,
    sent: isSwitching ? [] : sentQuery.data,
    isLoading: askedQuery.isLoading || sentQuery.isLoading || isSwitching,
    error: askedQuery.error ?? sentQuery.error,
  }
}

export default useTasks
