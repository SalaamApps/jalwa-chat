import setSavedMessageDone from '@jalwa/client/writes/setSavedMessageDone'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'

import Button from '../../components/Button.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import { useNavigation } from '../NavigationContext.tsx'

const SavedScreen = () => {
  const db = useClientDatabase()
  const { me, workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { saved, isLoading, error } = useSavedMessages()

  const handleDone = (id: string, isDone: boolean) => setSavedMessageDone(db, id, isDone)

  const handleUnsave = (messageId: string) => unsaveMessage(db, { messageId, userId: me.user.id })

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
              <Button variant='ghost' onClick={() => void handleDone(row.id, !row.completed_at)}>
                {row.completed_at ? 'Undo done' : 'Done'}
              </Button>
            )}
            <Button variant='ghost' onClick={() => void handleUnsave(row.message_id)}>
              Unsave
            </Button>
          </article>
        ))}
      </div>
    </>
  )
}

export default SavedScreen
