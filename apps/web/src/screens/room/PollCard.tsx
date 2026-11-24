import { isPollClosed, pickPollOption, type PollResults } from '@jalwa/client/pollResults'
import castVote from '@jalwa/client/writes/castVote'
import closePoll from '@jalwa/client/writes/closePoll'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'

import { useRoom } from './RoomContext.tsx'
import Button from '../../components/Button.tsx'
import formatTime from '../../data/formatTime.ts'

type Props = {
  poll: PollResults
  authorUserId: string
}

const PollCard = ({ poll, authorUserId }: Props) => {
  const db = useClientDatabase()
  const { room, userId, canInRoom } = useRoom()
  const { options, myOptionIds } = poll
  const isClosed = isPollClosed(poll)

  const handleVote = (optionId: string) =>
    castVote(db, {
      pollId: poll.id,
      roomId: room.room_id,
      workspaceId: room.workspace_id,
      userId,
      optionIds: pickPollOption(Boolean(poll.allows_multiple), myOptionIds, optionId),
    })

  const handleClose = () => closePoll(db, poll.id)

  return (
    <div className='mt-1 flex max-w-md flex-col gap-2 rounded-lg border border-zinc-200 p-3'>
      <p className='font-medium'>{poll.question}</p>
      {options.map((option) => (
        <button
          key={option.id}
          className={`flex items-center justify-between rounded-md border px-3 py-1.5 text-left ${myOptionIds.includes(option.id) ? 'border-accent-600 bg-accent-50' : 'border-zinc-200 hover:bg-zinc-50'} disabled:cursor-default disabled:hover:bg-transparent`}
          type='button'
          disabled={isClosed}
          onClick={() => void handleVote(option.id)}
        >
          <span>{option.text}</span>
          <span className='text-xs text-zinc-600'>{option.votes}</span>
        </button>
      ))}
      <div className='flex items-center justify-between gap-2 text-xs text-zinc-600'>
        <span>
          {poll.allows_multiple ? 'Pick any. ' : 'Pick one. '}
          {isClosed ? 'Closed.' : poll.closes_at && `Closes ${formatTime(poll.closes_at)}.`}
        </span>
        {!isClosed && (authorUserId === userId || canInRoom('poll.close_any')) && (
          <Button variant='ghost' onClick={() => void handleClose()}>
            Close poll
          </Button>
        )}
      </div>
    </div>
  )
}

export default PollCard
