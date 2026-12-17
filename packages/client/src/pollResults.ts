import parseJsonColumn from './parseJsonColumn.ts'
import type { PollRow } from './queries/selectRoomPolls.ts'

/**
 * A poll as people see it: its options with their vote counts and who chose each, which the person chose, and, if it
 * asks people to vote, how many of them have and who hasn't. Whether
 * it is closed depends on the time, so ask isPollClosed when rendering.
 */
export const pollResultsOf = (poll: PollRow, userId: string) => {
  const votes = parseJsonColumn<{ user_id: string; option_ids: string[] | null }[]>(poll.votes, [])
  const options = parseJsonColumn<{ id: string; text: string }[]>(poll.options, []).map((option) => {
    const voterIds = votes.filter((vote) => vote.option_ids?.includes(option.id)).map((vote) => vote.user_id)
    return { ...option, votes: voterIds.length, voterIds }
  })
  const voterIds = new Set(votes.filter((vote) => (vote.option_ids?.length ?? 0) > 0).map((vote) => vote.user_id))
  const recipientIds = parseJsonColumn<string[]>(poll.recipient_ids, [])
  return {
    ...poll,
    options,
    myOptionIds: votes.find((vote) => vote.user_id === userId)?.option_ids ?? [],
    // Of a poll that asks for votes: how many of those asked voted, and who hasn't yet
    askedVotedCount: recipientIds.filter((id) => voterIds.has(id)).length,
    waitingUserIds: recipientIds.filter((id) => !voterIds.has(id)),
  }
}

export const isPollClosed = (poll: Pick<PollRow, 'closed_at' | 'closes_at'>, now = new Date()) =>
  Boolean(poll.closed_at) || (poll.closes_at !== null && new Date(poll.closes_at) <= now)

/**
 * The option ids the person's vote holds once they pick an option: picking a chosen one takes it back, and a poll
 * that allows one choice swaps it. Empty means delete the vote.
 */
export const pickPollOption = (allowsMultiple: boolean, myOptionIds: string[], optionId: string) => {
  if (myOptionIds.includes(optionId)) return myOptionIds.filter((id) => id !== optionId)
  return allowsMultiple ? [...myOptionIds, optionId] : [optionId]
}

export type PollResults = ReturnType<typeof pollResultsOf>
