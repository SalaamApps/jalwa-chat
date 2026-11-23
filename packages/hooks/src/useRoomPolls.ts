import { pollResultsOf } from '@jalwa/client/pollResults'
import selectRoomPolls from '@jalwa/client/queries/selectRoomPolls'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's polls by message, kept live, each with its options' vote counts and the person's choice. Ask isPollClosed
 * and pickPollOption from @jalwa/client/pollResults when rendering and voting.
 */
const useRoomPolls = (roomId: string, userId: string) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectRoomPolls(db, { roomId }))
  // A message of another room never asks, so rows left from the last room need no filtering
  const pollsByMessage = useMemo(
    () => new Map(data.map((poll) => [poll.message_id, pollResultsOf(poll, userId)])),
    [data, userId],
  )
  return { pollsByMessage, isLoading, error }
}

export default useRoomPolls
