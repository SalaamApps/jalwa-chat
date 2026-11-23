import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import can from '@jalwa/shared/permissions/can'
import { RoomEventType } from '@jalwa/shared/messages'
import { RoomAudience, RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import { usePowerSync, useQuery } from '@powersync/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import Composer from './Composer.tsx'
import MessageItem from './MessageItem.tsx'
import { type MemberRow, type Panel, RoomContext, type RoomRow, useRoom } from './RoomContext.tsx'
import RoomDetails from './RoomDetails.tsx'
import useRoomExtras, { type MessageRow } from './useRoomExtras.ts'
import request from '../../api/request.ts'
import useRoomMessages from '@jalwa/hooks/useRoomMessages'
import useThreadMessages from '@jalwa/hooks/useThreadMessages'
import selectMessage from '@jalwa/client/queries/selectMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import Button from '../../components/Button.tsx'
import formatTime from '../../data/formatTime.ts'
import { useTyping } from '../../data/TypingContext.tsx'
import upsert from '../../data/upsert.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'

type Props = {
  roomId: string
  // A message to show, from a link to it
  messageId?: string
}

// Moves the person's read cursor for the room, or one thread, up to the newest message the device holds
const useMarkRead = (roomId: string, threadId: string | null, messages: MessageRow[]) => {
  const db = usePowerSync()
  const { me } = useNavigation()
  const cursorId = makeKeyedId('read_cursor', me.user.id, roomId, threadId ?? 'room')
  const { data: cursors } = useQuery<{ read_seq: number }>('SELECT read_seq FROM read_cursor WHERE id = ?', [cursorId])
  const newestSeq = Math.max(0, ...messages.map((message) => message.seq ?? 0))
  const readSeq = cursors[0]?.read_seq ?? 0

  useEffect(() => {
    if (newestSeq <= readSeq) return
    void db.writeTransaction((tx) =>
      upsert(tx, 'read_cursor', cursorId, {
        user_id: me.user.id,
        room_id: roomId,
        thread_id: threadId,
        read_seq: newestSeq,
        received_seq: newestSeq,
      }),
    )
  }, [db, cursorId, me.user.id, roomId, threadId, newestSeq, readSeq])
}

const ThreadPanel = ({
  rootId,
  threadUserId,
  extras,
}: {
  rootId: string
  threadUserId: string | null
  extras: ReturnType<typeof useRoomExtras>
}) => {
  const { room, nameOf, setPanel } = useRoom()
  const { root, replies, isLoading, error } = useThreadMessages({ threadId: rootId, threadUserId })
  useMarkRead(room.room_id, rootId, replies)

  return (
    <>
      <header className='flex h-12 items-center justify-between border-b border-zinc-200 px-4'>
        <h2 className='font-semibold'>{threadUserId ? `Task thread with ${nameOf(threadUserId)}` : 'Thread'}</h2>
        <Button
          variant='ghost'
          onClick={() => {
            setPanel(null)
          }}
        >
          Close
        </Button>
      </header>
      <div className='flex-1 overflow-y-auto py-2'>
        {root && <MessageItem message={root} extras={extras} inThread />}
        <p className='px-4 py-1 text-xs text-zinc-600'>
          {error && <span className='text-red-700'>The thread could not be read: {error.message}</span>}
          {!error && !isLoading && (replies.length === 1 ? '1 reply' : `${replies.length} replies`)}
        </p>
        {replies.map((reply) => (
          <MessageItem key={reply.id} message={reply} extras={extras} inThread />
        ))}
      </div>
      <Composer threadId={rootId} threadUserId={threadUserId} placeholder='Reply in the thread' />
    </>
  )
}

const PinsPanel = ({ extras }: { extras: ReturnType<typeof useRoomExtras> }) => {
  const { room, setPanel } = useRoom()
  const { data: pinned } = useQuery<MessageRow>(
    'SELECT message.* FROM message_pin JOIN message ON message.id = message_pin.message_id WHERE message_pin.room_id = ? ORDER BY message_pin.pinned_at DESC',
    [room.room_id],
  )

  return (
    <>
      <header className='flex h-12 items-center justify-between border-b border-zinc-200 px-4'>
        <h2 className='font-semibold'>Pinned messages</h2>
        <Button
          variant='ghost'
          onClick={() => {
            setPanel(null)
          }}
        >
          Close
        </Button>
      </header>
      <div className='flex-1 overflow-y-auto py-2'>
        {pinned.length === 0 && <p className='px-4 text-zinc-600'>Nothing is pinned. Pin a message from its menu.</p>}
        {pinned.map((message) => (
          <MessageItem key={message.id} message={message} extras={extras} inThread />
        ))}
      </div>
    </>
  )
}

const RoomScreen = ({ roomId, messageId }: Props) => {
  const { me, actor, workspace } = useNavigation()
  const { typingUserIds } = useTyping()
  const [panel, setPanel] = useState<Panel>(null)
  const [quoting, setQuoting] = useState<MessageRow | null>(null)
  const listEnd = useRef<HTMLDivElement>(null)
  const { nameOf } = usePeopleNames(workspace.id)
  const extras = useRoomExtras(roomId, me.user.id)

  const { data: rooms } = useQuery<RoomRow>('SELECT * FROM user_room WHERE room_id = ?', [roomId])
  // An admin's room list never holds a support conversation, so they open it from the inbox's row
  const { data: supportRooms } = useQuery<Omit<RoomRow, 'name'> & { support_user_id: string }>(
    `SELECT room_id, workspace_id, ? AS organisation_id, '${RoomKind.support}' AS kind, user_id AS support_user_id,
       NULL AS description, '${RoomPostPermission.everyone}' AS post_permission, '${RoomAudience.selected}' AS audience,
       0 AS allow_forwarding, NULL AS auto_delete_hours, NULL AS delete_at, 1 AS joined, NULL AS label_ids
     FROM support_conversation WHERE room_id = ?`,
    [workspace.organisation_id, roomId],
  )
  const { data: members } = useQuery<MemberRow>(
    'SELECT user_id, name, title, role, runs_workspace, label_ids FROM room_member WHERE room_id = ? AND left_at IS NULL ORDER BY name',
    [roomId],
  )
  const { messages, events, hasOlder, loadOlder, isLoading, error } = useRoomMessages(roomId, { pageSize: 200 })
  useMarkRead(roomId, null, messages)

  const supportRoom = supportRooms[0]
  const room = useMemo(
    () =>
      rooms[0] ??
      (supportRoom && { ...supportRoom, name: `${nameOf(supportRoom.support_user_id)} messaged the admins` }),
    [rooms, supportRoom, nameOf],
  )
  const isJoined = room ? Boolean(room.joined) : undefined

  // An admin whose devices do not hold every room brings this one onto them while they read it. Elsewhere it changes
  // nothing.
  useEffect(() => {
    if (isJoined === false) void request(`/rooms/${roomId}/open`, { method: 'POST' }).catch(() => undefined)
  }, [isJoined, roomId])

  // Follows the newest message, so showing older ones keeps the reader where they were
  const newestId = messages.at(-1)?.id
  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: 'end' })
  }, [newestId])

  // After the scroll to the end, so a linked message stays in view once the room loads
  const hasLinkedMessage = Boolean(room) && messages.some((message) => message.id === messageId)
  useEffect(() => {
    if (hasLinkedMessage) document.getElementById(`message-${messageId}`)?.scrollIntoView({ block: 'center' })
  }, [hasLinkedMessage, messageId])
  // A linked message of this room older than those shown brings in older pages until it is among them. One in a
  // thread, another room or not on the device never would, so it brings in nothing.
  const db = useClientDatabase()
  const { data: linkedRows } = useQuery(selectMessage(db, { messageId: messageId ?? '' }))
  // useQuery keeps the last link's row while a new one loads
  const linked = linkedRows.find((message) => message.id === messageId)
  const isLinkedHere = linked?.room_id === roomId && !linked.thread_id
  const isLinkedShown = messages.some((message) => message.id === messageId)
  useEffect(() => {
    if (isLinkedHere && !isLoading && !isLinkedShown && hasOlder) loadOlder()
  }, [isLinkedHere, isLoading, isLinkedShown, hasOlder, loadOlder])

  const canInRoom = useCallback(
    (action: Parameters<typeof can>[1]) =>
      room
        ? can(actor, action, {
            type: 'room',
            organisationId: room.organisation_id,
            workspaceId: room.workspace_id,
            roomId,
          })
        : false,
    [actor, room, roomId],
  )

  const messagesById = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages])
  const timeline = useMemo(
    () =>
      [
        ...messages.map((message) => ({ seq: message.seq ?? Number.MAX_SAFE_INTEGER, message, event: null })),
        ...events.map((event) => ({ seq: event.seq, message: null, event })),
      ].toSorted((a, b) => a.seq - b.seq),
    [messages, events],
  )

  const contextValue = useMemo(
    () => room && { room, members, userId: me.user.id, nameOf, canInRoom, setPanel, quoting, setQuoting },
    [room, members, me.user.id, nameOf, canInRoom, quoting],
  )

  if (!room || !contextValue) {
    return (
      <p className='p-6 text-zinc-600'>
        This room is not on this device. It may have been deleted, or you were removed.
      </p>
    )
  }

  const typing = typingUserIds(roomId).filter((id) => id !== me.user.id)

  return (
    <RoomContext value={contextValue}>
      <div className='flex min-h-0 flex-1'>
        <section className='flex min-w-0 flex-1 flex-col'>
          <header className='flex h-12 shrink-0 items-center justify-between gap-4 border-b border-zinc-200 px-4'>
            <div className='min-w-0'>
              <h1 className='truncate font-semibold'>{room.name}</h1>
              <p className='truncate text-xs text-zinc-600'>
                {room.description ?? (members.length === 1 ? '1 member' : `${members.length} members`)}
                {room.auto_delete_hours && `. Messages go after ${room.auto_delete_hours} hours`}
                {room.delete_at && `. The room is deleted ${formatTime(room.delete_at)}`}
              </p>
            </div>
            <div className='flex gap-1'>
              <Button
                variant='ghost'
                onClick={() => {
                  setPanel(panel?.kind === 'pins' ? null : { kind: 'pins' })
                }}
              >
                Pinned
              </Button>
              <Button
                variant='ghost'
                onClick={() => {
                  setPanel(panel?.kind === 'details' ? null : { kind: 'details' })
                }}
              >
                Details
              </Button>
            </div>
          </header>
          <div className='flex-1 overflow-y-auto py-2'>
            {error && <p className='px-4 py-6 text-red-700'>The messages could not be read: {error.message}</p>}
            {!error && !isLoading && timeline.length === 0 && (
              <p className='px-4 py-6 text-zinc-600'>No messages yet. Say hello.</p>
            )}
            {hasOlder && (
              <div className='px-4 py-1'>
                <Button variant='ghost' onClick={loadOlder}>
                  Show older messages
                </Button>
              </div>
            )}
            {timeline.map(({ message, event }) =>
              message ? (
                <MessageItem
                  key={message.id}
                  message={message}
                  extras={extras}
                  repliedTo={message.reply_to_message_id ? messagesById.get(message.reply_to_message_id) : undefined}
                  isHighlighted={message.id === messageId}
                />
              ) : (
                <p key={event.id} className='px-4 py-1 text-xs text-zinc-600'>
                  {nameOf(event.user_id)} {event.type === RoomEventType.memberJoined ? 'joined' : 'left'}{' '}
                  {formatTime(event.created_at)}
                </p>
              ),
            )}
            <div ref={listEnd} />
          </div>
          <p className='h-5 px-4 text-xs text-zinc-600'>
            {typing.length > 0 &&
              `${typing.map((id) => nameOf(id)).join(', ')} ${typing.length === 1 ? 'is' : 'are'} typing…`}
          </p>
          <Composer placeholder={`Message ${room.name}`} />
        </section>
        {panel && (
          <aside className='flex w-96 shrink-0 flex-col border-l border-zinc-200'>
            {panel.kind === 'thread' && (
              <ThreadPanel
                key={`${panel.rootId}:${panel.threadUserId}`}
                rootId={panel.rootId}
                threadUserId={panel.threadUserId}
                extras={extras}
              />
            )}
            {panel.kind === 'pins' && <PinsPanel extras={extras} />}
            {panel.kind === 'details' && <RoomDetails />}
          </aside>
        )}
      </div>
    </RoomContext>
  )
}

export default RoomScreen
