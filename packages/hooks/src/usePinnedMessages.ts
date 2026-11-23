import selectPinnedMessages from '@jalwa/client/queries/selectPinnedMessages'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// A room's pinned messages, the latest pinned first, and their ids to mark them in the timeline, kept live
const usePinnedMessages = (roomId: string) => {
  const db = useClientDatabase()
  const { data, isLoading, fetchReason, error } = useQuery(selectPinnedMessages(db, { roomId }))
  // useQuery keeps the last room's rows while the new query runs, so they are left out, and it is loading
  const pinned = useMemo(() => data.filter((message) => message.room_id === roomId), [data, roomId])
  const pinnedIds = useMemo(() => new Set(pinned.map((message) => message.id)), [pinned])
  return {
    pinned,
    pinnedIds,
    isLoading: isLoading || (fetchReason === 'settings-changed' && pinned.length === 0),
    error,
  }
}

export default usePinnedMessages
