import { usePowerSync, useQuery } from '@powersync/react'

import Button from '../../components/Button.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'

type SavedRow = {
  id: string
  room_id: string
  remind_at: string | null
  completed_at: string | null
  saved_at: string
  content: string | null
  author_user_id: string | null
  room_name: string | null
}

const SavedScreen = () => {
  const db = usePowerSync()
  const { workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { data: saved } = useQuery<SavedRow>(
    `SELECT saved_message.id, saved_message.room_id, saved_message.remind_at, saved_message.completed_at,
       saved_message.saved_at,
       message.content, message.author_user_id, user_room.name AS room_name
     FROM saved_message
     LEFT JOIN message ON message.id = saved_message.message_id
     LEFT JOIN user_room ON user_room.room_id = saved_message.room_id
     ORDER BY saved_message.saved_at DESC`,
  )

  // Done keeps the message saved and stops its reminder. Undoing sets the reminder again.
  const handleDone = async (id: string, isDone: boolean) => {
    await db.execute('UPDATE saved_message SET completed_at = ? WHERE id = ?', [
      isDone ? null : new Date().toISOString(),
      id,
    ])
  }

  const handleUnsave = async (id: string) => {
    await db.execute('DELETE FROM saved_message WHERE id = ?', [id])
  }

  return (
    <>
      <ScreenHeader title='Saved' description='Messages you saved, with any reminder you set.' />
      <div className='flex-1 overflow-y-auto px-6 py-2'>
        {saved.length === 0 && <p className='py-4 text-zinc-600'>Nothing saved. Save a message from its menu.</p>}
        {saved.map((row) => (
          <article key={row.id} className='flex items-start gap-4 border-b border-zinc-200 py-3'>
            <div className='min-w-0 flex-1'>
              <p className='text-xs text-zinc-600'>
                {row.room_name ?? 'A room no longer on this device'}, {nameOf(row.author_user_id)}, saved{' '}
                {formatTime(row.saved_at)}
                {row.remind_at && `, reminder ${formatTime(row.remind_at)}${row.completed_at ? ', done' : ''}`}
              </p>
              <p className='truncate'>{row.content ?? 'The message is no longer on this device.'}</p>
            </div>
            <Button
              variant='ghost'
              onClick={() => {
                go({ kind: 'room', roomId: row.room_id })
              }}
            >
              Open room
            </Button>
            {row.remind_at && (
              <Button variant='ghost' onClick={() => void handleDone(row.id, Boolean(row.completed_at))}>
                {row.completed_at ? 'Undo done' : 'Done'}
              </Button>
            )}
            <Button variant='ghost' onClick={() => void handleUnsave(row.id)}>
              Unsave
            </Button>
          </article>
        ))}
      </div>
    </>
  )
}

export default SavedScreen
