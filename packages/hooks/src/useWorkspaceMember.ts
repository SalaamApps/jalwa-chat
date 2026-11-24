import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import selectWorkspaceMember from '@jalwa/client/queries/selectWorkspaceMember'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's membership of a workspace, kept live, with the label groups the workspace groups room lists by
const useWorkspaceMember = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectWorkspaceMember(db, { userId, workspaceId }))
  const member = data.find((row) => row.workspace_id === workspaceId) ?? null
  return {
    member,
    defaultGroupingIds: parseJsonColumn<string[]>(member?.default_grouping ?? null, []),
    isLoading,
    error,
  }
}

export default useWorkspaceMember
