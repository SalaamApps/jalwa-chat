import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { toEditableText, toMessageContent } from '@jalwa/client/mentionText'
import deleteMessage from '@jalwa/client/writes/deleteMessage'
import editMessage from '@jalwa/client/writes/editMessage'
import saveMessage from '@jalwa/client/writes/saveMessage'
import setHidden from '@jalwa/client/writes/setHidden'
import setPinned from '@jalwa/client/writes/setPinned'
import setReaction from '@jalwa/client/writes/setReaction'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import can from '@jalwa/shared/permissions/can'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import AttachmentList from './AttachmentList.tsx'
import MessageContent from './MessageContent.tsx'
import PollCard from './PollCard.tsx'
import { useRoom } from './RoomContext.tsx'
import TaskCard from './TaskCard.tsx'
import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import { Checkbox, Input, Textarea } from '../../components/inputs.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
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
  const db = useClientDatabase()
  const { members, nameOf } = useRoom()
  const { register, handleSubmit } = useForm({ defaultValues: { text: toEditableText(message.content, nameOf) } })

  // edit_base_at says which version this changes, so an edit made elsewhere since is refused rather than lost
  const handleSave = handleSubmit(async ({ text }) => {
    await editMessage(db, {
      messageId: message.id,
      content: toMessageContent(text.trim(), members),
      editBaseAt: message.edited_at,
    })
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
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, isJoined: true })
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
  const db = useClientDatabase()
  const { room, members, userId, nameOf, canInRoom, setPanel, setQuoting } = useRoom()
  const { actor } = useNavigation()
  const [mode, setMode] = useState<Mode>(null)
  const [showHidden, setShowHidden] = useState(false)

  const reactions = extras.reactionsByMessage.get(message.id) ?? []
  const attachments = extras.attachmentsByMessage.get(message.id) ?? []
  const poll = extras.pollsByMessage.get(message.id)
  const todo = extras.tasksByMessage.get(message.id)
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
  // As the server allows: an edit only of a message of one's own that isn't a forwarded copy, poll or task, while one
  // may still post here, and deleting one's own only while the organisation isn't read-only
  const canPost =
    room.post_permission === RoomPostPermission.admins
      ? canInRoom('message.post_in_broadcast')
      : canInRoom('message.post')
  const canEdit = isMine && Boolean(message.content) && !forward && !poll && !todo && canPost
  const canDeleteOwn = can(actor, 'message.delete_own', { type: 'organisation', organisationId: room.organisation_id })

  const emojiCounts = new Map<string, number>()
  for (const reaction of reactions) emojiCounts.set(reaction.emoji, (emojiCounts.get(reaction.emoji) ?? 0) + 1)

  const ids = { messageId: message.id, roomId: room.room_id, workspaceId: room.workspace_id, userId }

  // Choosing the reaction the person already gave takes it away
  const handleReact = (emoji: string) => setReaction(db, { ...ids, emoji: myReaction?.emoji === emoji ? null : emoji })

  const handleDelete = () => deleteMessage(db, message.id)

  const handlePin = () => setPinned(db, { ...ids, isPinned: !isPinned })

  const handleSave = (remindAt: string | null) => saveMessage(db, { ...ids, remindAt })

  const handleUnsave = () => unsaveMessage(db, ids)

  const handleHideAuthor = () => setHidden(db, { userId, hiddenUserId: message.author_user_id, isHidden: true })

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
          {poll && <PollCard poll={poll} authorUserId={message.author_user_id} />}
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
          {canEdit && (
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
          {((isMine && canDeleteOwn) || canInRoom('message.delete_any')) && (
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
