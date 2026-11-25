import selectReadCursor from '@jalwa/client/queries/selectReadCursor'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

type UseReadCursor = { userId: string; roomId: string; threadId: string | null }

// How far the person has read a room's own timeline, or one thread, kept live: 0 before they read any of it
const useReadCursor = ({ userId, roomId, threadId }: UseReadCursor) => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectReadCursor(db, { userId, roomId, threadId }))
  // useQuery keeps the last room's rows while the new query runs
  const cursor = data.find((row) => row.room_id === roomId && row.thread_id === threadId)
  return { readSeq: cursor?.read_seq ?? 0, isLoading }
}

export default useReadCursor
