import { pollResultsOf } from '@jalwa/client/pollResults'
import { selectRoomPolls, selectRoomVotes } from '@jalwa/client/queries/selectRoomPolls'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import groupBy from '@jalwa/client/groupBy'
import useClientDatabase from './useClientDatabase.ts'

/**
 * A room's polls by message, kept live, each with its options' vote counts, the person's choice and whether it is
 * closed. Pick an option with pickPollOption from @jalwa/client/pollResults.
 */
const useRoomPolls = (roomId: string, userId: string) => {
  const db = useClientDatabase()
  const pollQuery = useQuery(selectRoomPolls(db, { roomId }))
  const voteQuery = useQuery(selectRoomVotes(db, { roomId }))
  const pollsByMessage = useMemo(() => {
    const votesByPoll = groupBy(voteQuery.data, (vote) => vote.poll_id)
    return new Map(
      pollQuery.data.map((poll) => [poll.message_id, pollResultsOf(poll, votesByPoll.get(poll.id) ?? [], userId)]),
    )
  }, [pollQuery.data, voteQuery.data, userId])
  return {
    pollsByMessage,
    isLoading: pollQuery.isLoading || voteQuery.isLoading,
    error: pollQuery.error ?? voteQuery.error,
  }
}

export default useRoomPolls
