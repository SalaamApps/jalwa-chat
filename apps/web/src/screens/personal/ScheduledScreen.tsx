import { usePowerSync, useQuery } from '@powersync/react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import Button from '../../components/Button.tsx'
import { Input, Textarea } from '../../components/inputs.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import formatTime from '../../data/formatTime.ts'
import toLocalInput from '../../data/toLocalInput.ts'

type ScheduledRow = { id: string; room_id: string; content: string; send_at: string; room_name: string | null }

const ScheduledItem = ({ row }: { row: ScheduledRow }) => {
  const db = usePowerSync()
  const [editing, setEditing] = useState(false)
  const { register, handleSubmit } = useForm({ values: { content: row.content, sendAt: toLocalInput(row.send_at) } })

  const handleSave = handleSubmit(async ({ content, sendAt }) => {
    await db.execute('UPDATE scheduled_message SET content = ?, send_at = ? WHERE id = ?', [
      content,
      new Date(sendAt).toISOString(),
      row.id,
    ])
    setEditing(false)
  })

  const handleCancel = async () => {
    await db.execute('DELETE FROM scheduled_message WHERE id = ?', [row.id])
  }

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
          {row.room_name}, sends {formatTime(row.send_at)}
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
  const { data: scheduled } = useQuery<ScheduledRow>(
    `SELECT scheduled_message.*, user_room.name AS room_name FROM scheduled_message
     LEFT JOIN user_room ON user_room.room_id = scheduled_message.room_id ORDER BY send_at`,
  )

  return (
    <>
      <ScreenHeader
        title='Scheduled'
        description='Messages that send themselves later. The backend sends each one when it is due.'
      />
      <div className='flex-1 overflow-y-auto px-6 py-2'>
        {scheduled.length === 0 && (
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
