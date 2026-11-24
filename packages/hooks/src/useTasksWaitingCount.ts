import countTasksWaiting from '@jalwa/client/queries/countTasksWaiting'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// How many open tasks in a workspace wait on the person's own answer, kept live, for a badge
const useTasksWaitingCount = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const { data } = useQuery(countTasksWaiting(db, { userId, workspaceId }))
  // useQuery keeps the last workspace's count while the new query runs
  return data.find((row) => row.workspace_id === workspaceId)?.count ?? 0
}

export default useTasksWaitingCount
