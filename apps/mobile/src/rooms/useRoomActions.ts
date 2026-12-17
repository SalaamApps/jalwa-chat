import markRead from '@jalwa/client/writes/markRead'
import updateRoomPreference, { type UpdateRoomPreferencePayload } from '@jalwa/client/writes/updateRoomPreference'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useMemo } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

type Room = { room_id: string; newest_seq: number | null; marked_unread: number | null }

/**
 * What the room list's swipes and long-press do to a room. Each writes to the phone first and syncs when it can.
 */
const useRoomActions = () => {
  const db = useClientDatabase()
  const { session } = useSession()
  const userId = session?.userId ?? ''

  return useMemo(() => {
    const update = (room: Room, payload: UpdateRoomPreferencePayload) => {
      updateRoomPreference(db, { userId, roomId: room.room_id }, payload).catch((error: unknown) => {
        console.error('[ROOMS] Could not change the room setting', error)
      })
    }

    return {
      markRead: (room: Room) => {
        if (room.marked_unread) update(room, { isMarkedUnread: false, unreadFromSeq: null })
        if (room.newest_seq === null) return
        markRead(db, { userId, roomId: room.room_id, threadId: null, seq: room.newest_seq }).catch((error: unknown) => {
          console.error('[ROOMS] Could not mark the room read', error)
        })
      },
      markUnread: (room: Room) => {
        update(room, { isMarkedUnread: true, unreadFromSeq: null })
      },
      setPinned: (room: Room, isPinned: boolean) => {
        update(room, { isPinned })
      },
      setHidden: (room: Room, isHidden: boolean) => {
        update(room, { isHidden })
      },
      // Null unmutes
      muteUntil: (room: Room, mutedUntil: string | null) => {
        update(room, { mutedUntil })
      },
      setNotificationLevel: (room: Room, notificationLevel: UpdateRoomPreferencePayload['notificationLevel']) => {
        update(room, { notificationLevel })
      },
    }
  }, [db, userId])
}

export default useRoomActions
