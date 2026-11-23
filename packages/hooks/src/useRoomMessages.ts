import selectRoomEvents from '@jalwa/client/queries/selectRoomEvents'
import selectRoomMessages from '@jalwa/client/queries/selectRoomMessages'
import { useQuery } from '@powersync/react'
import { useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's newest messages, oldest first, and its events among them, kept live. loadOlder shows another page before
 * them. The page count starts again when the room changes.
 */
const useRoomMessages = (roomId: string, { pageSize = 50 }: { pageSize?: number } = {}) => {
  const db = useClientDatabase()
  const [pages, setPages] = useState({ roomId, count: 1 })
  const count = pages.roomId === roomId ? pages.count : 1
  const limit = count * pageSize

  const { data: messages, isLoading } = useQuery(selectRoomMessages(db, { roomId, limit }))
  const hasOlder = messages.length >= limit
  // Events from the oldest message shown on, or every event once nothing older is left
  const fromSeq = hasOlder ? (messages[0]?.seq ?? 0) : 0
  const { data: events } = useQuery(selectRoomEvents(db, { roomId, fromSeq }))

  const loadOlder = () => {
    if (hasOlder) setPages({ roomId, count: count + 1 })
  }

  return { messages, events, hasOlder, loadOlder, isLoading }
}

export default useRoomMessages
