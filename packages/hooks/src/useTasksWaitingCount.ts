import countTasksWaiting from '@jalwa/client/queries/countTasksWaiting'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// How many open tasks in a workspace wait on the person's own answer, kept live, for a badge
const useTasksWaitingCount = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const { data } = useQuery(countTasksWaiting(db, { userId, workspaceId }))
  return data[0]?.count ?? 0
}

export default useTasksWaitingCount
