import type { ScheduledMessageRow } from '@jalwa/client/queries/selectScheduledMessages'
import deleteScheduledMessage from '@jalwa/client/writes/deleteScheduledMessage'
import updateScheduledMessage from '@jalwa/client/writes/updateScheduledMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useScheduledMessages from '@jalwa/hooks/useScheduledMessages'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import Button from '../../components/Button.tsx'
import { Input, Textarea } from '../../components/inputs.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import formatTime from '../../data/formatTime.ts'
import toLocalInput from '../../data/toLocalInput.ts'

const ScheduledItem = ({ row }: { row: ScheduledMessageRow }) => {
  const db = useClientDatabase()
  const [editing, setEditing] = useState(false)
  const { register, handleSubmit } = useForm({ values: { content: row.content, sendAt: toLocalInput(row.send_at) } })

  const handleSave = handleSubmit(async ({ content, sendAt }) => {
    await updateScheduledMessage(db, row.id, { content, sendAt: new Date(sendAt).toISOString() })
    setEditing(false)
  })

  const handleCancel = () => deleteScheduledMessage(db, row.id)

  if (editing) {
    return (
      <form className='flex flex-col gap-2 border-b border-zinc-200 py-3' onSubmit={handleSave}>
        <Textarea rows={2} required {...register('content')} />
        <Input type='datetime-local' className='w-auto' required {...register('sendAt')} />
        <div className='flex gap-2'>
          <Button type='submit' variant='primary'>
            Save changes
          </Button>
          <Button
            variant='ghost'
            onClick={() => {
              setEditing(false)
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    )
  }

  return (
    <article className='flex items-start gap-4 border-b border-zinc-200 py-3'>
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-zinc-600'>
          {row.room_name ?? 'A room no longer on this device'}, sends {formatTime(row.send_at)}
        </p>
        <p className='whitespace-pre-wrap'>{row.content}</p>
      </div>
      <Button
        variant='ghost'
        onClick={() => {
          setEditing(true)
        }}
      >
        Edit
      </Button>
      <Button variant='ghost' className='text-red-700' onClick={() => void handleCancel()}>
        Cancel sending
      </Button>
    </article>
  )
}

const ScheduledScreen = () => {
  const { scheduled, isLoading, error } = useScheduledMessages()

  return (
    <>
      <ScreenHeader
        title='Scheduled'
        description='Messages that send themselves later. The backend sends each one when it is due.'
      />
      <div className='flex-1 overflow-y-auto px-6 py-2'>
        {error && <p className='py-4 text-red-700'>Your scheduled messages could not be read: {error.message}</p>}
        {!isLoading && scheduled.length === 0 && (
          <p className='py-4 text-zinc-600'>Nothing scheduled. Pick Schedule in a room’s composer.</p>
        )}
        {scheduled.map((row) => (
          <ScheduledItem key={row.id} row={row} />
        ))}
      </div>
    </>
  )
}

export default ScheduledScreen
