import parseJsonColumn from './parseJsonColumn.ts'
import type { PollRow, VoteRow } from './queries/selectRoomPolls.ts'

/**
 * A poll as people see it: its options with their vote counts, which the person chose, and whether it is closed.
 * Pass the poll's votes only.
 */
export const pollResultsOf = (poll: PollRow, votes: VoteRow[], userId: string, now = new Date()) => {
  const choices = votes.map((vote) => ({
    userId: vote.user_id,
    optionIds: parseJsonColumn<string[]>(vote.option_ids, []),
  }))
  const options = parseJsonColumn<{ id: string; text: string }[]>(poll.options, []).map((option) => ({
    ...option,
    votes: choices.filter((choice) => choice.optionIds.includes(option.id)).length,
  }))
  return {
    ...poll,
    options,
    myOptionIds: choices.find((choice) => choice.userId === userId)?.optionIds ?? [],
    isClosed: Boolean(poll.closed_at) || (poll.closes_at !== null && new Date(poll.closes_at) <= now),
  }
}

/**
 * The option ids the person's vote holds once they pick an option: picking a chosen one takes it back, and a poll
 * that allows one choice swaps it. Empty means delete the vote.
 */
export const pickPollOption = (allowsMultiple: boolean, myOptionIds: string[], optionId: string) => {
  if (myOptionIds.includes(optionId)) return myOptionIds.filter((id) => id !== optionId)
  return allowsMultiple ? [...myOptionIds, optionId] : [optionId]
}

export type PollResults = ReturnType<typeof pollResultsOf>
