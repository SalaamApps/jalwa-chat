import markRead from '@jalwa/client/writes/markRead'
import updateRoomPreference, { type UpdateRoomPreferencePayload } from '@jalwa/client/writes/updateRoomPreference'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import type { NotificationLevel } from '@jalwa/shared/preferences'
import { useMemo } from 'react'

type Room = { room_id: string; newest_seq: number | null; marked_unread: number | null }

// What a room's menu in the sidebar does to it, as the phone's swipes do. Each writes locally first and syncs
const useRoomActions = (userId: string) => {
  const db = useClientDatabase()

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
      // Null follows the person's own default
      setNotificationLevel: (room: Room, notificationLevel: NotificationLevel | null) => {
        update(room, { notificationLevel })
      },
      // Null unmutes
      muteUntil: (room: Room, mutedUntil: string | null) => {
        update(room, { mutedUntil })
      },
    }
  }, [db, userId])
}

export default useRoomActions
