import selectRoomEvents from '@jalwa/client/queries/selectRoomEvents'
import selectRoomMessages from '@jalwa/client/queries/selectRoomMessages'
import { useQuery } from '@powersync/react'
import { useCallback, useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's newest messages, oldest first, and its events among them, kept live. loadOlder shows another page before
 * them. Changing the room starts again from one page, and is loading until the new room's messages are in, rather than
 * handing back the last room's.
 */
const useRoomMessages = (roomId: string, { pageSize = 50 }: { pageSize?: number } = {}) => {
  const db = useClientDatabase()
  const [pages, setPages] = useState({ roomId, count: 1 })
  if (pages.roomId !== roomId) setPages({ roomId, count: 1 })
  const count = pages.roomId === roomId ? pages.count : 1
  const limit = count * pageSize

  const messageQuery = useQuery(selectRoomMessages(db, { roomId, limit }))
  // useQuery keeps the last rows while a changed query runs, so rows of another room are left out, and with none of
  // this room's yet it is loading
  const messages = messageQuery.data.filter((message) => message.room_id === roomId)
  // False while a raised limit's page loads, as the rows are still the last page's, so one call loads one page
  const hasOlder = messages.length >= limit
  // Events from the oldest message shown on, or every event once nothing older is left
  const fromSeq = hasOlder ? (messages[0]?.seq ?? 0) : 0
  const eventQuery = useQuery(selectRoomEvents(db, { roomId, fromSeq }))
  const events = eventQuery.data.filter((event) => event.room_id === roomId)
  // Only the messages say a room is loading. Events follow the window as it moves, and at worst show a moment later.
  const isSwitching = messageQuery.fetchReason === 'settings-changed' && messages.length === 0

  const loadOlder = useCallback(() => {
    if (hasOlder) setPages({ roomId, count: count + 1 })
  }, [hasOlder, roomId, count])

  return {
    messages,
    events,
    hasOlder,
    loadOlder,
    isLoading: messageQuery.isLoading || eventQuery.isLoading || isSwitching,
    error: messageQuery.error ?? eventQuery.error,
  }
}

export default useRoomMessages
