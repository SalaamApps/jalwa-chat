import selectAdminWorkspace from '@jalwa/client/queries/selectAdminWorkspace'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// Whether an admin's devices hold every room of a workspace, which they do until they choose otherwise, kept live
const useAdminWorkspace = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectAdminWorkspace(db, { userId, workspaceId }))
  const row = data.find(($row) => $row.workspace_id === workspaceId)
  return { holdsAll: Boolean(row?.holds_all ?? 1), isLoading, error }
}

export default useAdminWorkspace
