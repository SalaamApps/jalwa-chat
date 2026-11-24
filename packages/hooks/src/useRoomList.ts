import selectRoomList from '@jalwa/client/queries/selectRoomList'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The person's rooms in a workspace, kept live: name, their settings, unread count and @ mention, and the last
 * message for its preview. Pinned first, then the most recent.
 */
const useRoomList = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const query = useQuery(selectRoomList(db, { userId, workspaceId }))
  // useQuery keeps the last workspace's rows while the new query runs
  const data = useMemo(() => query.data.filter((room) => room.workspace_id === workspaceId), [query.data, workspaceId])
  return { ...query, data }
}

export default useRoomList
