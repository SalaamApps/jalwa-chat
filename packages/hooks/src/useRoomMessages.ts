import selectRoomEvents from '@jalwa/client/queries/selectRoomEvents'
import selectRoomMessages from '@jalwa/client/queries/selectRoomMessages'
import { useQuery } from '@powersync/react'
import { useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's newest messages, oldest first, and its events among them, kept live. loadOlder shows another page before
 * them. Changing the room starts again from one page, and never hands back the last room's messages while the new
 * room's load.
 */
const useRoomMessages = (roomId: string, { pageSize = 50 }: { pageSize?: number } = {}) => {
  const db = useClientDatabase()
  const [pages, setPages] = useState({ roomId, count: 1 })
  if (pages.roomId !== roomId) setPages({ roomId, count: 1 })
  const limit = (pages.roomId === roomId ? pages.count : 1) * pageSize

  const messageQuery = useQuery(selectRoomMessages(db, { roomId, limit }))
  // useQuery keeps the last rows while a changed query runs, so rows of another room are left out
  const messages = messageQuery.data.filter((message) => message.room_id === roomId)
  const hasOlder = messages.length >= limit
  // Events from the oldest message shown on, or every event once nothing older is left
  const fromSeq = hasOlder ? (messages[0]?.seq ?? 0) : 0
  const eventQuery = useQuery(selectRoomEvents(db, { roomId, fromSeq }))
  const events = eventQuery.data.filter((event) => event.room_id === roomId)

  const loadOlder = () => {
    if (hasOlder) setPages({ roomId, count: limit / pageSize + 1 })
  }

  return {
    messages,
    events,
    hasOlder,
    loadOlder,
    isLoading: messageQuery.isLoading || eventQuery.isLoading,
    error: messageQuery.error ?? eventQuery.error,
  }
}

export default useRoomMessages
