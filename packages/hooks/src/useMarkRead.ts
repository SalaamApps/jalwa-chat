import selectReadCursor from '@jalwa/client/queries/selectReadCursor'
import markRead from '@jalwa/client/writes/markRead'
import { useQuery } from '@powersync/react'
import { useEffect } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseMarkRead = {
  userId: string
  roomId: string
  // Null for the room's own timeline
  threadId: string | null
  // The newest seq of what the person sees, 0 for none
  newestSeq: number
}

// Moves the person's read cursor up to the newest message they see while it shows, a room's or one thread's
const useMarkRead = ({ userId, roomId, threadId, newestSeq }: UseMarkRead) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectReadCursor(db, { userId, roomId, threadId }))
  const cursor = data.find((row) => row.room_id === roomId && row.thread_id === threadId)
  const readSeq = cursor?.read_seq ?? 0

  useEffect(() => {
    if (newestSeq <= readSeq) return
    void markRead(db, { userId, roomId, threadId, seq: newestSeq })
  }, [db, userId, roomId, threadId, newestSeq, readSeq])
}

export default useMarkRead
