import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { usePowerSync } from '@powersync/react'

import { useRoom } from './RoomContext.tsx'
import type { PollRow, RoomExtras } from './useRoomExtras.ts'
import Button from '../../components/Button.tsx'
import formatTime from '../../data/formatTime.ts'
import parseJsonColumn from '../../data/parseJsonColumn.ts'
import upsert from '../../data/upsert.ts'

type Props = {
  poll: PollRow
  authorUserId: string
  extras: RoomExtras
}

const PollCard = ({ poll, authorUserId, extras }: Props) => {
  const db = usePowerSync()
  const { room, userId, canInRoom } = useRoom()
  const votes = extras.votesByPoll.get(poll.id) ?? []
  const options = extras.parseOptions(poll)
  const myOptionIds = parseJsonColumn<string[]>(votes.find((vote) => vote.user_id === userId)?.option_ids ?? null, [])
  const isClosed = Boolean(poll.closed_at) || (poll.closes_at !== null && new Date(poll.closes_at) <= new Date())
  const voteId = makeKeyedId('poll_vote', poll.id, userId)

  const countFor = (optionId: string) =>
    votes.filter((vote) => parseJsonColumn<string[]>(vote.option_ids, []).includes(optionId)).length

  const handleVote = async (optionId: string) => {
    const isChosen = myOptionIds.includes(optionId)
    let optionIds = poll.allows_multiple ? [...myOptionIds, optionId] : [optionId]
    if (isChosen) optionIds = myOptionIds.filter((id) => id !== optionId)

    if (optionIds.length === 0) {
      await db.execute('DELETE FROM poll_vote WHERE id = ?', [voteId])
      return
    }
    await db.writeTransaction((tx) =>
      upsert(tx, 'poll_vote', voteId, {
        poll_id: poll.id,
        room_id: room.room_id,
        workspace_id: room.workspace_id,
        user_id: userId,
        option_ids: JSON.stringify(optionIds),
        voted_at: new Date().toISOString(),
      }),
    )
  }

  const handleClose = async () => {
    await db.execute('UPDATE poll SET closed_at = ? WHERE id = ?', [new Date().toISOString(), poll.id])
  }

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
          <span className='text-xs text-zinc-600'>{countFor(option.id)}</span>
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
