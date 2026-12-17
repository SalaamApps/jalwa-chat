import { isPollClosed, pickPollOption, type PollResults } from '@jalwa/client/pollResults'
import castVote from '@jalwa/client/writes/castVote'
import closePoll from '@jalwa/client/writes/closePoll'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { cn } from 'cn'
import { Check } from 'lucide-react'

import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover.tsx'
import formatTime from '../data/formatTime.ts'
import { useRoom } from './RoomContext.tsx'

type Props = {
  poll: PollResults
  authorUserId: string
  isMine: boolean
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[POLL] Could not ${what}`, error)
}

/**
 * A poll as bars, each option filled by its share of the votes, the person's own ticked. Clicking one votes, and See
 * votes shows who chose each, as everyone in the room can. In a room that hides its members, only its admins see the
 * results: the device of anyone else holds no vote but their own. One that asks people to vote counts how many of them
 * have, and See votes lists who hasn't yet.
 */
const PollCard = ({ poll, authorUserId, isMine }: Props) => {
  const db = useClientDatabase()
  const { room, userId, canInRoom, nameOf } = useRoom()
  const { options, myOptionIds, askedVotedCount, waitingUserIds } = poll
  const isClosed = isPollClosed(poll)
  const areResultsHidden = Boolean(room.members_hidden) && !canInRoom('room.add_member')
  const totalVotes = areResultsHidden ? 0 : options.reduce((total, option) => total + option.votes, 0)
  // Voting is reacting to the poll, which members of a broadcast room may do too
  const canVote = !isClosed && canInRoom('message.react')
  const canClose = !isClosed && (authorUserId === userId || canInRoom('poll.close_any'))
  const askedCount = askedVotedCount + waitingUserIds.length
  const isAsking = Boolean(poll.asks_votes) && !areResultsHidden && askedCount > 0
  const isAskingMe = Boolean(poll.asks_votes) && !isClosed && waitingUserIds.includes(userId)

  const handleVote = (optionId: string) => {
    castVote(db, {
      pollId: poll.id,
      roomId: room.room_id,
      workspaceId: room.workspace_id,
      userId,
      optionIds: pickPollOption(Boolean(poll.allows_multiple), myOptionIds, optionId),
    }).catch(logFailure('vote'))
  }

  return (
    <div className='flex w-80 max-w-full flex-col gap-2'>
      <p className='font-semibold'>{poll.question}</p>
      <p className='text-xs opacity-75'>
        {poll.allows_multiple ? 'Pick any' : 'Pick one'}
        {isAskingMe && ' · You’re asked to vote'}
      </p>
      {options.map((option) => {
        const isChosen = myOptionIds.includes(option.id)
        const share = totalVotes > 0 ? option.votes / totalVotes : 0
        return (
          <button
            key={option.id}
            type='button'
            aria-pressed={isChosen}
            disabled={!canVote}
            className={cn(
              'relative flex items-center gap-2 overflow-hidden rounded-lg px-3 py-2 text-left disabled:cursor-default',
              isMine ? 'bg-white/15 enabled:hover:bg-white/25' : 'bg-muted enabled:hover:bg-accent',
            )}
            onClick={() => {
              handleVote(option.id)
            }}
          >
            <span
              aria-hidden
              className={cn('absolute inset-y-0 left-0', isMine ? 'bg-white/25' : 'bg-primary/15')}
              style={{ width: `${share * 100}%` }}
            />
            <span
              className={cn(
                'relative flex size-4 shrink-0 items-center justify-center rounded-full border',
                isChosen && (isMine ? 'border-white bg-white text-primary' : 'border-primary bg-primary text-white'),
              )}
            >
              {isChosen && <Check className='size-3' strokeWidth={3} />}
            </span>
            <span className='relative flex-1'>{option.text}</span>
            {!areResultsHidden && <span className='relative text-xs tabular-nums opacity-75'>{option.votes}</span>}
          </button>
        )
      })}
      <div className='flex items-center justify-between gap-2 text-xs opacity-75'>
        <span>
          {areResultsHidden && 'Only the room’s admins see the results'}
          {!areResultsHidden && !isAsking && totalVotes === 0 && 'No votes yet'}
          {!isAsking && totalVotes > 0 && (totalVotes === 1 ? '1 vote' : `${totalVotes} votes`)}
          {isAsking && `${askedVotedCount} of ${askedCount} voted`}
          {isClosed && ' · Closed'}
          {!isClosed && poll.closes_at && ` · Closes ${formatTime(poll.closes_at)}`}
        </span>
        {(totalVotes > 0 || isAsking) && (
          <Popover>
            <PopoverTrigger className='font-medium underline-offset-2 hover:underline'>See votes</PopoverTrigger>
            <PopoverContent className='max-h-96 w-64 overflow-y-auto' align='start'>
              {options.map((option) => (
                <section key={option.id} aria-label={option.text} className='py-1'>
                  <h3 className='text-xs font-medium text-muted-foreground'>
                    {option.text} · {option.votes === 1 ? '1 vote' : `${String(option.votes)} votes`}
                  </h3>
                  <ul className='text-sm'>
                    {option.voterIds
                      .map((voterId) => (voterId === userId ? 'You' : nameOf(voterId)))
                      .toSorted((first, second) => first.localeCompare(second))
                      .map((name, index) => (
                        <li key={`${name}-${String(index)}`}>{name}</li>
                      ))}
                  </ul>
                </section>
              ))}
              {isAsking && waitingUserIds.length > 0 && (
                <section aria-label='Not voted yet' className='py-1'>
                  <h3 className='text-xs font-medium text-muted-foreground'>Not voted yet · {waitingUserIds.length}</h3>
                  <ul className='text-sm'>
                    {waitingUserIds
                      .map((waitingId) => (waitingId === userId ? 'You' : nameOf(waitingId)))
                      .toSorted((first, second) => first.localeCompare(second))
                      .map((name, index) => (
                        <li key={`${name}-${String(index)}`}>{name}</li>
                      ))}
                  </ul>
                </section>
              )}
            </PopoverContent>
          </Popover>
        )}
        {canClose && (
          <button
            type='button'
            className='font-medium underline-offset-2 hover:underline'
            onClick={() => {
              closePoll(db, poll.id).catch(logFailure('close the poll'))
            }}
          >
            Close poll
          </button>
        )}
      </div>
    </div>
  )
}

export default PollCard
