import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { RoomRole } from '@jalwa/shared/roles'
import { usePowerSync, useQuery } from '@powersync/react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import AttachmentList from './AttachmentList.tsx'
import MessageContent from './MessageContent.tsx'
import { toEditableText, toMessageContent } from './mentionText.ts'
import PollCard from './PollCard.tsx'
import { useRoom } from './RoomContext.tsx'
import TaskCard from './TaskCard.tsx'
import type { MessageRow, RoomExtras } from './useRoomExtras.ts'
import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import { Checkbox, Input, Textarea } from '../../components/inputs.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import upsert from '../../data/upsert.ts'
import { useNavigation } from '../NavigationContext.tsx'

type Props = {
  message: MessageRow
  extras: RoomExtras
  repliedTo?: MessageRow
  inThread?: boolean
  isHighlighted?: boolean
}

type Mode = 'edit' | 'forward' | 'report' | 'save' | null

const EditForm = ({ message, onDone }: { message: MessageRow; onDone: () => void }) => {
  const db = usePowerSync()
  const { members, nameOf } = useRoom()
  const { register, handleSubmit } = useForm({ defaultValues: { text: toEditableText(message.content, nameOf) } })

  // edit_base_at says which version this changes, so an edit made elsewhere since is refused rather than lost
  const handleSave = handleSubmit(async ({ text }) => {
    await db.execute('UPDATE message SET content = ?, edited_at = ?, edit_base_at = ? WHERE id = ?', [
      toMessageContent(text.trim(), members),
      new Date().toISOString(),
      message.edited_at,
      message.id,
    ])
    onDone()
  })

  return (
    <form className='flex flex-col gap-2' onSubmit={handleSave}>
      <Textarea rows={3} autoFocus {...register('text', { required: true })} />
      <div className='flex gap-2'>
        <Button type='submit' variant='primary'>
          Save changes
        </Button>
        <Button variant='ghost' onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

const ForwardForm = ({ message, onDone }: { message: MessageRow; onDone: () => void }) => {
  const { workspace } = useNavigation()
  const { data: rooms } = useQuery<{ room_id: string; name: string }>(
    'SELECT room_id, name FROM user_room WHERE workspace_id = ? AND joined ORDER BY name',
    [workspace.id],
  )
  const { register, handleSubmit } = useForm<{ roomIds: string[] }>({ defaultValues: { roomIds: [] } })
  const { run, busy, error } = useAction()

  const handleForward = handleSubmit(({ roomIds }) =>
    run(async () => {
      await request(`/messages/${message.id}/forward`, { method: 'POST', body: { roomIds } })
      onDone()
    }),
  )

  return (
    <form className='flex flex-col gap-2 rounded-lg border border-zinc-200 p-3' onSubmit={handleForward}>
      <p className='font-medium'>Forward to</p>
      {rooms.map((room) => (
        <Checkbox key={room.room_id} label={room.name} value={room.room_id} {...register('roomIds')} />
      ))}
      <ErrorText error={error} />
      <div className='flex gap-2'>
        <Button type='submit' variant='primary' busy={busy}>
          Forward
        </Button>
        <Button variant='ghost' onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

const ReportForm = ({ message, onDone }: { message: MessageRow; onDone: () => void }) => {
  const { register, handleSubmit } = useForm<{ note: string }>()
  const { run, busy, error } = useAction()

  const handleReport = handleSubmit(({ note }) =>
    run(async () => {
      await request(`/messages/${message.id}/report`, { method: 'POST', body: { note: note.trim() || null } })
      onDone()
    }),
  )

  return (
    <form className='flex flex-col gap-2 rounded-lg border border-zinc-200 p-3' onSubmit={handleReport}>
      <p className='font-medium'>Report this message to the organisation's owners</p>
      <Textarea rows={2} placeholder='What is wrong with it? Optional.' {...register('note')} />
      <ErrorText error={error} />
      <div className='flex gap-2'>
        <Button type='submit' variant='danger' busy={busy}>
          Send report
        </Button>
        <Button variant='ghost' onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

const SaveForm = ({ onSave, onDone }: { onSave: (remindAt: string | null) => Promise<void>; onDone: () => void }) => {
  const { register, handleSubmit } = useForm<{ remindAt: string }>()

  const handleSave = handleSubmit(async ({ remindAt }) => {
    await onSave(remindAt ? new Date(remindAt).toISOString() : null)
    onDone()
  })

  return (
    <form className='flex items-end gap-2 rounded-lg border border-zinc-200 p-3' onSubmit={handleSave}>
      <label className='flex flex-col gap-1'>
        <span className='font-medium'>Remind me</span>
        <Input type='datetime-local' {...register('remindAt')} />
      </label>
      <Button type='submit' variant='primary'>
        Save message
      </Button>
      <Button variant='ghost' onClick={onDone}>
        Cancel
      </Button>
    </form>
  )
}

const MessageItem = ({ message, extras, repliedTo, inThread = false, isHighlighted = false }: Props) => {
  const db = usePowerSync()
  const { room, members, userId, nameOf, canInRoom, setPanel, setQuoting } = useRoom()
  const [mode, setMode] = useState<Mode>(null)
  const [showHidden, setShowHidden] = useState(false)

  const reactions = extras.reactionsByMessage.get(message.id) ?? []
  const attachments = extras.attachmentsByMessage.get(message.id) ?? []
  const poll = extras.pollsByMessage.get(message.id)
  const todo = extras.todosByMessage.get(message.id)
  const forward = extras.forwardsByMessage.get(message.id)
  const saved = extras.savedByMessage.get(message.id)
  const isPinned = extras.pinnedIds.has(message.id)
  const threads = extras.threadCountsByRoot.get(message.id) ?? []
  const replyCount = threads.reduce((total, thread) => total + thread.replies, 0)
  const isMine = message.author_user_id === userId
  const author = members.find((member) => member.user_id === message.author_user_id)
  // The backend refuses hiding an admin of a room or workspace the person is in
  const isAuthorAdmin = author?.role === RoomRole.admin || Boolean(author?.runs_workspace)
  const isDeleted = Boolean(message.deleted_at)
  const isHiddenAuthor = extras.hiddenUserIds.has(message.author_user_id) && !showHidden
  const myReaction = reactions.find((reaction) => reaction.user_id === userId)

  const emojiCounts = new Map<string, number>()
  for (const reaction of reactions) emojiCounts.set(reaction.emoji, (emojiCounts.get(reaction.emoji) ?? 0) + 1)

  const handleReact = async (emoji: string) => {
    const id = makeKeyedId('message_reaction', message.id, userId)
    if (myReaction?.emoji === emoji) {
      await db.execute('DELETE FROM message_reaction WHERE id = ?', [id])
      return
    }
    await db.writeTransaction((tx) =>
      upsert(tx, 'message_reaction', id, {
        message_id: message.id,
        room_id: room.room_id,
        workspace_id: room.workspace_id,
        user_id: userId,
        emoji,
        reacted_at: new Date().toISOString(),
      }),
    )
  }

  const handleDelete = async () => {
    await db.execute('UPDATE message SET deleted_at = ? WHERE id = ?', [new Date().toISOString(), message.id])
  }

  const handlePin = async () => {
    const id = makeKeyedId('message_pin', message.id)
    if (isPinned) {
      await db.execute('DELETE FROM message_pin WHERE id = ?', [id])
      return
    }
    await db.execute(
      'INSERT INTO message_pin (id, message_id, room_id, workspace_id, pinned_by_user_id) VALUES (?, ?, ?, ?, ?)',
      [id, message.id, room.room_id, room.workspace_id, userId],
    )
  }

  const handleSave = (remindAt: string | null) =>
    db.writeTransaction((tx) =>
      upsert(tx, 'saved_message', makeKeyedId('saved_message', userId, message.id), {
        user_id: userId,
        message_id: message.id,
        room_id: room.room_id,
        remind_at: remindAt,
        saved_at: new Date().toISOString(),
      }),
    )

  const handleUnsave = async () => {
    await db.execute('DELETE FROM saved_message WHERE id = ?', [makeKeyedId('saved_message', userId, message.id)])
  }

  const handleHideAuthor = async () => {
    await db.execute('INSERT INTO hidden_person (id, user_id, hidden_user_id) VALUES (?, ?, ?)', [
      makeKeyedId('hidden_person', userId, message.author_user_id),
      userId,
      message.author_user_id,
    ])
  }

  if (isHiddenAuthor) {
    return (
      <div className='px-4 py-1 text-xs text-zinc-600'>
        A message from someone you hid.{' '}
        <button
          className='text-accent-700 hover:underline'
          type='button'
          onClick={() => {
            setShowHidden(true)
          }}
        >
          Show it
        </button>
      </div>
    )
  }

  return (
    <article
      id={inThread ? undefined : `message-${message.id}`}
      className={`group relative flex flex-col px-4 py-1.5 ${isHighlighted ? 'bg-amber-50' : 'hover:bg-zinc-50'}`}
    >
      {repliedTo && (
        <button
          className='truncate border-l-2 border-zinc-300 pl-2 text-left text-xs text-zinc-600 hover:text-zinc-900'
          type='button'
          title='Show the message'
          onClick={() => {
            document.getElementById(`message-${repliedTo.id}`)?.scrollIntoView({ block: 'center' })
          }}
        >
          Replying to {nameOf(repliedTo.author_user_id)}:{' '}
          {repliedTo.deleted_at ? 'a deleted message' : repliedTo.content}
        </button>
      )}
      <header className='flex items-baseline gap-2'>
        <span className='font-semibold'>{nameOf(message.author_user_id)}</span>
        <span className='text-xs text-zinc-600'>
          {formatTime(message.client_created_at)}
          {message.seq === null && ', sending'}
          {message.edited_at && !isDeleted && ', edited'}
          {isPinned && ', pinned'}
          {saved && `, saved${saved.remind_at ? ` until ${formatTime(saved.remind_at)}` : ''}`}
          {message.expires_at && `, goes ${formatTime(message.expires_at)}`}
        </span>
      </header>
      {forward && <p className='text-xs text-zinc-600'>Forwarded from {forward.original_author_name ?? 'someone'}</p>}

      {isDeleted && <p className='text-zinc-600 italic'>This message was deleted.</p>}
      {!isDeleted && mode === 'edit' && (
        <EditForm
          message={message}
          onDone={() => {
            setMode(null)
          }}
        />
      )}
      {!isDeleted && mode !== 'edit' && (
        <>
          {message.content && <MessageContent content={message.content} nameOf={nameOf} />}
          {attachments.length > 0 && <AttachmentList attachments={attachments} />}
          {poll && <PollCard poll={poll} authorUserId={message.author_user_id} extras={extras} />}
          {todo && !inThread && <TaskCard todo={todo} extras={extras} />}
        </>
      )}

      {emojiCounts.size > 0 && (
        <div className='mt-1 flex flex-wrap gap-1'>
          {[...emojiCounts].map(([emoji, count]) => (
            <button
              key={emoji}
              className={`rounded-full border px-2 text-xs ${myReaction?.emoji === emoji ? 'border-accent-600 bg-accent-50' : 'border-zinc-200 hover:bg-zinc-100'}`}
              type='button'
              title={reactions
                .filter((reaction) => reaction.emoji === emoji)
                .map((reaction) => nameOf(reaction.user_id))
                .join(', ')}
              onClick={() => void handleReact(emoji)}
            >
              {emoji} {count}
            </button>
          ))}
        </div>
      )}

      {!inThread && !todo && threads.length > 0 && (
        <button
          className='self-start text-xs font-medium text-accent-700 hover:underline'
          type='button'
          onClick={() => {
            setPanel({ kind: 'thread', rootId: message.id, threadUserId: null })
          }}
        >
          {replyCount === 1 ? '1 reply' : `${replyCount} replies`}
        </button>
      )}

      {mode === 'forward' && (
        <ForwardForm
          message={message}
          onDone={() => {
            setMode(null)
          }}
        />
      )}
      {mode === 'report' && (
        <ReportForm
          message={message}
          onDone={() => {
            setMode(null)
          }}
        />
      )}
      {mode === 'save' && (
        <SaveForm
          onSave={handleSave}
          onDone={() => {
            setMode(null)
          }}
        />
      )}

      {!isDeleted && mode === null && (
        <div className='absolute top-1 right-4 hidden items-center gap-0.5 rounded-md border border-zinc-200 bg-white p-0.5 shadow-sm group-focus-within:flex group-hover:flex'>
          {canInRoom('message.react') &&
            extras.quickReactions.map((emoji) => (
              <button
                key={emoji}
                className='rounded px-1 hover:bg-zinc-100'
                type='button'
                title={`React with ${emoji}`}
                onClick={() => void handleReact(emoji)}
              >
                {emoji}
              </button>
            ))}
          {!inThread && !todo && (
            <Button
              variant='ghost'
              onClick={() => {
                setPanel({ kind: 'thread', rootId: message.id, threadUserId: null })
              }}
            >
              Reply
            </Button>
          )}
          {!inThread && (
            <Button
              variant='ghost'
              onClick={() => {
                setQuoting(message)
              }}
            >
              Quote
            </Button>
          )}
          {isMine && (
            <Button
              variant='ghost'
              onClick={() => {
                setMode('edit')
              }}
            >
              Edit
            </Button>
          )}
          {canInRoom('message.pin') && (
            <Button variant='ghost' onClick={() => void handlePin()}>
              {isPinned ? 'Unpin' : 'Pin'}
            </Button>
          )}
          {saved ? (
            <Button variant='ghost' onClick={() => void handleUnsave()}>
              Unsave
            </Button>
          ) : (
            <Button
              variant='ghost'
              onClick={() => {
                setMode('save')
              }}
            >
              Save
            </Button>
          )}
          {Boolean(room.allow_forwarding) && (
            <Button
              variant='ghost'
              onClick={() => {
                setMode('forward')
              }}
            >
              Forward
            </Button>
          )}
          {!isMine && (
            <>
              <Button
                variant='ghost'
                onClick={() => {
                  setMode('report')
                }}
              >
                Report
              </Button>
              {!isAuthorAdmin && (
                <Button variant='ghost' onClick={() => void handleHideAuthor()}>
                  Hide person
                </Button>
              )}
            </>
          )}
          {(isMine || canInRoom('message.delete_any')) && (
            <Button variant='ghost' className='text-red-700 hover:text-red-800' onClick={() => void handleDelete()}>
              Delete
            </Button>
          )}
        </div>
      )}
    </article>
  )
}

export default MessageItem
