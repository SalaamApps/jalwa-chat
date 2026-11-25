import markRead from '@jalwa/client/writes/markRead'
import updateRoomPreference, { type UpdateRoomPreferencePayload } from '@jalwa/client/writes/updateRoomPreference'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useMemo } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

type Room = { room_id: string; last_seq: number | null; marked_unread: number | null }

// Far enough ahead to mean "until I turn it back on", and still a date every database and phone can hold
export const MUTED_FOREVER = '9999-12-31T00:00:00.000Z'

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
        if (room.marked_unread) update(room, { isMarkedUnread: false })
        // A last message still on its way has no seq yet, and is the person's own
        if (room.last_seq === null) return
        markRead(db, { userId, roomId: room.room_id, threadId: null, seq: room.last_seq }).catch((error: unknown) => {
          console.error('[ROOMS] Could not mark the room read', error)
        })
      },
      markUnread: (room: Room) => {
        update(room, { isMarkedUnread: true })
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
