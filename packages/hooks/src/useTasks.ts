import { selectTasksAsked, selectTasksSent } from '@jalwa/client/queries/selectTasks'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The tasks asked of the person and the linked accounts they look after, and those they sent, in a workspace. Open
 * ones first, then the soonest due.
 */
const useTasks = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const askedQuery = useQuery(selectTasksAsked(db, { userId, workspaceId }))
  const sentQuery = useQuery(selectTasksSent(db, { userId, workspaceId }))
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
