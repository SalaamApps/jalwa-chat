import selectRoomReactions from '@jalwa/client/queries/selectRoomReactions'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import groupBy from '@jalwa/client/groupBy'
import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's reactions grouped by message, oldest first, kept live. One query for the room, so each message looks its
 * reactions up rather than querying.
 */
const useRoomReactions = (roomId: string) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectRoomReactions(db, { roomId }))
  // A message of another room never asks, so rows left from the last room need no filtering
  const reactionsByMessage = useMemo(() => groupBy(data, (reaction) => reaction.message_id), [data])
  return { reactionsByMessage, isLoading, error }
}

export default useRoomReactions
