import markRead from '@jalwa/client/writes/markRead'
import { useEffect } from 'react'

import useClientDatabase from './useClientDatabase.ts'
import useReadCursor from './useReadCursor.ts'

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
  const { readSeq } = useReadCursor({ userId, roomId, threadId })

  useEffect(() => {
    if (newestSeq <= readSeq) return
    void markRead(db, { userId, roomId, threadId, seq: newestSeq })
  }, [db, userId, roomId, threadId, newestSeq, readSeq])
}

export default useMarkRead
