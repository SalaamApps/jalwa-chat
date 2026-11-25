import selectWorkspaceUnread from '@jalwa/client/queries/selectWorkspaceUnread'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

export type WorkspaceUnread = { unreadRooms: number; mentioned: boolean }

/**
 * Each of the person's workspaces by id, with how many rooms have something unread and whether a mention waits, kept
 * live. A workspace with nothing unread may be missing.
 */
const useWorkspaceUnread = (userId: string) => {
  const db = useClientDatabase()
  // Mutes that run out while the app is open count again when the rows next change
  const now = useMemo(() => new Date().toISOString(), [])
  const { data } = useQuery(selectWorkspaceUnread(db, { userId, now }))
  return useMemo(
    () =>
      new Map<string, WorkspaceUnread>(
        data.map((row) => [row.workspace_id, { unreadRooms: row.unread_rooms, mentioned: row.mentioned === 1 }]),
      ),
    [data],
  )
}

export default useWorkspaceUnread
