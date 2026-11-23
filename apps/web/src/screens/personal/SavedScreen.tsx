import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import { usePowerSync } from '@powersync/react'

import Button from '../../components/Button.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'

const SavedScreen = () => {
  const db = usePowerSync()
  const { workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { saved, isLoading, error } = useSavedMessages()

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
        {error && <p className='py-4 text-red-700'>Your saved messages could not be read: {error.message}</p>}
        {!isLoading && saved.length === 0 && (
          <p className='py-4 text-zinc-600'>Nothing saved. Save a message from its menu.</p>
        )}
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
