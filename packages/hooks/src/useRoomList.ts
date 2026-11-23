import selectRoomList from '@jalwa/client/queries/selectRoomList'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The person's rooms in a workspace, kept live: name, their settings, unread count and @ mention, and the last
 * message for its preview. Pinned first, then the most recent.
 */
const useRoomList = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  return useQuery(selectRoomList(db, { userId, workspaceId }))
}

export default useRoomList
