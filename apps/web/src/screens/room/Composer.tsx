import attachmentKindOf from '@jalwa/client/attachmentKindOf'
import { toMessageContent } from '@jalwa/client/mentionText'
import postMessage from '@jalwa/client/writes/postMessage'
import scheduleMessage from '@jalwa/client/writes/scheduleMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

import { useRoom } from './RoomContext.tsx'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select, Textarea } from '../../components/inputs.tsx'
import useAction from '../../components/useAction.ts'
import { useTyping } from '../../data/TypingContext.tsx'
import uploadFile from '../../data/uploadFile.ts'

type Props = {
  threadId?: string | null
  threadUserId?: string | null
  placeholder: string
}

type Extra = 'poll' | 'task' | 'schedule' | null

type ComposerForm = {
  text: string
  pollQuestion: string
  pollOptions: string
  pollAllowsMultiple: boolean
  pollClosesAt: string
  taskUserIds: string[]
  taskDueAt: string
  taskNeedsHandIn: boolean
  sendAt: string
}

const toIsoOrNull = (value: string) => (value ? new Date(value).toISOString() : null)

// Writes a message on the device, or keeps it to send later, which the backend posts when it is due
const Composer = ({ threadId = null, threadUserId = null, placeholder }: Props) => {
  const db = useClientDatabase()
  const { room, members, userId, nameOf, canInRoom, quoting: roomQuoting, setQuoting } = useRoom()
  const { sendTyping } = useTyping()
  const [extra, setExtra] = useState<Extra>(null)
  const [files, setFiles] = useState<File[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const { register, handleSubmit, reset, setValue, getValues, setFocus } = useForm<ComposerForm>({
    defaultValues: { taskUserIds: [], pollAllowsMultiple: false, taskNeedsHandIn: false },
  })
  // Quoting is for the room's own composer, never a thread's
  const quoting = threadId ? null : roomQuoting
  const replyToMessageId = quoting?.id ?? null

  useEffect(() => {
    if (quoting) setFocus('text')
  }, [quoting, setFocus])
  const { run, busy, error } = useAction()
  const canPost =
    room.post_permission === RoomPostPermission.admins
      ? canInRoom('message.post_in_broadcast')
      : canInRoom('message.post')

  const handleSend = handleSubmit((values) =>
    run(async () => {
      const content = toMessageContent(values.text.trim(), members)
      if (!content && (extra === 'schedule' || extra === 'task' || (extra !== 'poll' && files.length === 0))) {
        throw new Error('Write a message first.')
      }
      const ids = { roomId: room.room_id, workspaceId: room.workspace_id, userId }

      if (extra === 'schedule') {
        await scheduleMessage(db, {
          ...ids,
          content,
          replyToMessageId,
          threadId,
          sendAt: new Date(values.sendAt).toISOString(),
        })
        reset()
        setExtra(null)
        if (quoting) setQuoting(null)
        return
      }

      const attachments = await Promise.all(
        files.map(async (file) => ({
          storedFileId: await uploadFile(room.organisation_id, file),
          kind: attachmentKindOf(file.type),
          name: file.name,
          contentType: file.type,
          sizeBytes: file.size,
        })),
      )
      await postMessage(db, {
        ...ids,
        content,
        replyToMessageId,
        threadId,
        threadUserId,
        attachments,
        poll:
          extra === 'poll'
            ? {
                question: values.pollQuestion,
                options: values.pollOptions
                  .split('\n')
                  .map((text) => text.trim())
                  .filter(Boolean),
                allowsMultiple: values.pollAllowsMultiple,
                closesAt: toIsoOrNull(values.pollClosesAt),
              }
            : undefined,
        task:
          extra === 'task'
            ? {
                chosenUserIds: values.taskUserIds,
                dueAt: toIsoOrNull(values.taskDueAt),
                needsHandIn: values.taskNeedsHandIn,
              }
            : undefined,
      })

      reset()
      setFiles([])
      setExtra(null)
      if (quoting) setQuoting(null)
    }),
  )

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    void handleSend()
  }

  const handleMention = (name: string) => {
    if (!name) return
    setValue('text', `${getValues('text')}@${name} `)
  }

  const toggleExtra = (next: Extra) => {
    setExtra(extra === next ? null : next)
  }

  if (!canPost) {
    return <p className='border-t border-zinc-200 px-4 py-3 text-zinc-600'>Only room admins can post here.</p>
  }

  return (
    <form className='flex flex-col gap-2 border-t border-zinc-200 p-3' onSubmit={handleSend}>
      {extra === 'poll' && (
        <div className='grid grid-cols-2 gap-2 rounded-lg border border-zinc-200 p-3'>
          <Field label='Question'>
            <Input required {...register('pollQuestion')} />
          </Field>
          <Field label='Closes'>
            <Input type='datetime-local' {...register('pollClosesAt')} />
          </Field>
          <Field label='Options' hint='One per line.'>
            <Textarea rows={3} required {...register('pollOptions')} />
          </Field>
          <Checkbox label='People can pick more than one' {...register('pollAllowsMultiple')} />
        </div>
      )}
      {extra === 'task' && (
        <div className='flex flex-col gap-2 rounded-lg border border-zinc-200 p-3'>
          <p className='font-medium'>Ask people to do this</p>
          <p className='text-xs text-zinc-600'>Pick nobody to ask everyone in the room.</p>
          <div className='flex flex-wrap gap-x-4 gap-y-1'>
            {members
              .filter((member) => member.user_id !== userId)
              .map((member) => (
                <Checkbox
                  key={member.user_id}
                  label={member.name ?? 'Someone'}
                  value={member.user_id}
                  {...register('taskUserIds')}
                />
              ))}
          </div>
          <Field label='Due'>
            <Input type='datetime-local' className='w-auto' {...register('taskDueAt')} />
          </Field>
          <Checkbox label='People send their work in their thread, then hand it in' {...register('taskNeedsHandIn')} />
        </div>
      )}
      {extra === 'schedule' && (
        <div className='rounded-lg border border-zinc-200 p-3'>
          <Field label='Send at'>
            <Input type='datetime-local' className='w-auto' required {...register('sendAt')} />
          </Field>
        </div>
      )}
      {quoting && (
        <p className='flex items-center gap-2 border-l-2 border-accent-600 pl-2 text-xs text-zinc-600'>
          <span className='flex-1 truncate'>
            Replying to {nameOf(quoting.author_user_id)}: {quoting.content}
          </span>
          <button
            className='text-accent-700 hover:underline'
            type='button'
            onClick={() => {
              setQuoting(null)
            }}
          >
            Cancel
          </button>
        </p>
      )}
      {files.length > 0 && (
        <p className='text-xs text-zinc-600'>
          Attaching {files.map((file) => file.name).join(', ')}.{' '}
          <button
            className='text-accent-700 hover:underline'
            type='button'
            onClick={() => {
              setFiles([])
            }}
          >
            Remove files
          </button>
        </p>
      )}
      <Textarea
        rows={2}
        placeholder={placeholder}
        onKeyDown={handleKeyDown}
        {...register('text', {
          onChange: () => {
            sendTyping(room.room_id)
          },
        })}
      />
      <ErrorText error={error} />
      <div className='flex items-center gap-1'>
        <input
          ref={fileInput}
          className='hidden'
          type='file'
          multiple
          onChange={(event) => {
            setFiles([...(event.target.files ?? [])])
          }}
        />
        <Button variant='ghost' disabled={extra === 'schedule'} onClick={() => fileInput.current?.click()}>
          Attach
        </Button>
        {!threadId && (
          <Button
            variant='ghost'
            onClick={() => {
              toggleExtra('poll')
            }}
          >
            Poll
          </Button>
        )}
        {!threadId && canInRoom('todo.create') && (
          <Button
            variant='ghost'
            onClick={() => {
              toggleExtra('task')
            }}
          >
            Task
          </Button>
        )}
        <Button
          variant='ghost'
          onClick={() => {
            toggleExtra('schedule')
          }}
        >
          Schedule
        </Button>
        <Select
          className='w-auto'
          value=''
          aria-label='Mention someone'
          onChange={(event) => {
            handleMention(event.target.value)
          }}
        >
          <option value=''>Mention…</option>
          {members.map((member) => (
            <option key={member.user_id} value={member.name ?? ''}>
              {member.name}
            </option>
          ))}
          {canInRoom('message.mention_all') && <option value='all'>@all</option>}
          {canInRoom('message.mention_all') && <option value='important'>@important</option>}
        </Select>
        <span className='flex-1' />
        <Button type='submit' variant='primary' busy={busy}>
          {extra === 'schedule' ? 'Schedule message' : 'Send'}
        </Button>
      </div>
    </form>
  )
}

export default Composer
