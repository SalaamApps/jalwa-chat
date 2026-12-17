import readSeqAtOpenOf from '@jalwa/client/readSeqAtOpenOf'
import updateRoomPreference from '@jalwa/client/writes/updateRoomPreference'
import { useEffect, useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'
import useReadCursor from './useReadCursor.ts'
import useRoomPreference from './useRoomPreference.ts'

type Opening = { readSeq: number; wasMarkedUnread: boolean }

/**
 * Where a room's "New messages" line goes as it opens, from readSeqAtOpenOf. Kept while reading moves the cursor on, so the line stays put. Opening a room
 * marked unread clears the mark. Null until both are known.
 */
const useReadSeqAtOpen = ({ userId, roomId }: { userId: string; roomId: string }): number | null => {
  const db = useClientDatabase()
  const { readSeq, isLoading } = useReadCursor({ userId, roomId, threadId: null })
  const { preference, isLoading: isLoadingPreference } = useRoomPreference({ userId, roomId })
  const [opening, setOpening] = useState<Opening | null>(null)

  if (opening === null && !isLoading && !isLoadingPreference) {
    setOpening({
      readSeq: readSeqAtOpenOf(readSeq, preference),
      wasMarkedUnread: Boolean(preference?.marked_unread),
    })
  }

  useEffect(() => {
    if (!opening?.wasMarkedUnread) return
    updateRoomPreference(db, { userId, roomId }, { isMarkedUnread: false, unreadFromSeq: null }).catch(
      (error: unknown) => {
        console.error('[ROOMS] Could not clear the room’s unread mark', error)
      },
    )
  }, [db, userId, roomId, opening])

  return opening?.readSeq ?? null
}

export default useReadSeqAtOpen
