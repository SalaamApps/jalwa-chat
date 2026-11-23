import can from '@jalwa/shared/permissions/can'
import { RoomKind } from '@jalwa/shared/rooms'
import { useQuery } from '@powersync/react'
import { useState } from 'react'

import { type Place, useNavigation } from './NavigationContext.tsx'
import request from '../api/request.ts'
import ErrorText from '../components/ErrorText.tsx'
import useAction from '../components/useAction.ts'
import parseJsonColumn from '../data/parseJsonColumn.ts'
import usePeopleNames from '../data/usePeopleNames.ts'
import CreateRoomForm from './room/CreateRoomForm.tsx'

export type RoomListRow = {
  room_id: string
  kind: RoomKind
  name: string
  joined: number
  label_ids: string | null
  pinned: number | null
  hidden: number | null
  marked_unread: number | null
  muted_until: string | null
  unread: number
}

type LabelRow = { id: string; name: string; group_id: string | null }

// Keep the unread count in step with SUPPORT_INBOX_QUERY
const ROOMS_QUERY = `
  SELECT user_room.room_id, user_room.kind, user_room.name, user_room.joined, user_room.label_ids,
    room_preference.pinned, room_preference.hidden, room_preference.marked_unread, room_preference.muted_until,
    (SELECT count(*) FROM message
      WHERE message.room_id = user_room.room_id AND message.thread_id IS NULL AND message.deleted_at IS NULL
      AND message.author_user_id != ?1
      AND message.author_user_id NOT IN (SELECT hidden_user_id FROM hidden_person)
      AND message.seq > coalesce(
        (SELECT read_seq FROM read_cursor WHERE read_cursor.room_id = user_room.room_id AND read_cursor.thread_id IS NULL), 0)
    ) AS unread
  FROM user_room
  LEFT JOIN room_preference ON room_preference.room_id = user_room.room_id
  WHERE user_room.workspace_id = ?2
  ORDER BY room_preference.pinned DESC, user_room.name COLLATE NOCASE`

// Keep the unread count in step with ROOMS_QUERY
const SUPPORT_INBOX_QUERY = `
  SELECT support_conversation.room_id, support_conversation.user_id, support_conversation.waiting,
    (SELECT count(*) FROM message
      WHERE message.room_id = support_conversation.room_id AND message.thread_id IS NULL AND message.deleted_at IS NULL
      AND message.author_user_id != ?1
      AND message.seq > coalesce(
        (SELECT read_seq FROM read_cursor
          WHERE read_cursor.room_id = support_conversation.room_id AND read_cursor.thread_id IS NULL), 0)
    ) AS unread
  FROM support_conversation
  WHERE support_conversation.workspace_id = ?2
  ORDER BY support_conversation.waiting DESC, support_conversation.last_message_at DESC`

const NavItem = ({ place, label, badge }: { place: Place; label: string; badge?: number }) => {
  const { place: current, go } = useNavigation()
  const isCurrent =
    current.kind === place.kind &&
    (place.kind !== 'room' || (current.kind === 'room' && current.roomId === place.roomId))

  return (
    <button
      className={`flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left ${isCurrent ? 'bg-accent-100 font-medium text-accent-700' : 'text-zinc-700 hover:bg-zinc-200'}`}
      type='button'
      onClick={() => {
        go(place)
      }}
    >
      <span className='truncate'>{label}</span>
      {Boolean(badge) && (
        <span className='rounded-full bg-accent-600 px-1.5 text-xs font-semibold text-white'>{badge}</span>
      )}
    </button>
  )
}

const RoomGroup = ({ title, rooms }: { title: string; rooms: RoomListRow[] }) =>
  rooms.length > 0 && (
    <div className='flex flex-col'>
      <h3 className='px-2 pt-3 pb-1 text-xs font-semibold text-zinc-600'>{title}</h3>
      {rooms.map((room) => (
        <NavItem
          key={room.room_id}
          place={{ kind: 'room', roomId: room.room_id }}
          label={`${room.pinned ? '★ ' : ''}${room.name}${room.muted_until && new Date(room.muted_until) > new Date() ? ' (muted)' : ''}`}
          badge={room.unread || (room.marked_unread ? 1 : 0)}
        />
      ))}
    </div>
  )

const Sidebar = () => {
  const { me, actor, workspace, go } = useNavigation()
  const [showHidden, setShowHidden] = useState(false)
  const [creatingRoom, setCreatingRoom] = useState(false)
  const support = useAction()
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  } as const
  const organisation = me.organisations.find(($organisation) => $organisation.id === workspace.organisation_id)

  const { nameOf } = usePeopleNames(workspace.id)
  const { data: rooms } = useQuery<RoomListRow>(ROOMS_QUERY, [me.user.id, workspace.id])
  const { data: supportInbox } = useQuery<{ room_id: string; user_id: string; waiting: number; unread: number }>(
    SUPPORT_INBOX_QUERY,
    [me.user.id, workspace.id],
  )
  const { data: preference } = useQuery<{ grouping: string | null }>(
    `SELECT coalesce(user_preference.grouping_group_ids, workspace_member.default_grouping) AS grouping
     FROM workspace_member LEFT JOIN user_preference ON 1
     WHERE workspace_member.workspace_id = ? AND workspace_member.user_id = ?`,
    [workspace.id, me.user.id],
  )
  const groupingGroupId = parseJsonColumn<string[]>(preference[0]?.grouping ?? null, [])[0]
  const { data: groupLabels } = useQuery<LabelRow>(
    'SELECT id, name, group_id FROM label WHERE group_id = ? AND archived_at IS NULL ORDER BY position',
    [groupingGroupId ?? ''],
  )
  const { data: tasksWaiting } = useQuery<{ count: number }>(
    `SELECT count(*) AS count FROM todo_recipient
     JOIN todo ON todo.id = todo_recipient.todo_id
     WHERE todo_recipient.user_id = ? AND todo.closed_at IS NULL AND todo.workspace_id = ?
     AND NOT EXISTS (SELECT 1 FROM todo_response WHERE todo_response.todo_id = todo.id AND todo_response.thread_user_id = todo_recipient.user_id)`,
    [me.user.id, workspace.id],
  )

  const visible = rooms.filter((room) => showHidden || !room.hidden)
  const joined = visible.filter((room) => room.joined && room.kind === RoomKind.room)
  const supportRooms = visible.filter((room) => room.kind === RoomKind.support)
  const notJoined = visible.filter((room) => !room.joined && room.kind === RoomKind.room)
  const hiddenCount = rooms.filter((room) => room.hidden).length

  const groups = groupLabels.map((label) => ({
    title: label.name,
    rooms: joined.filter((room) => parseJsonColumn<string[]>(room.label_ids, []).includes(label.id)),
  }))
  const ungrouped = joined.filter((room) => !groups.some((group) => group.rooms.includes(room)))

  const handleContactAdmins = () =>
    support.run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/support`, {
        method: 'POST',
      })
      go({ kind: 'room', roomId: room.id })
    })

  return (
    <aside className='flex w-64 shrink-0 flex-col gap-1 overflow-y-auto border-r border-zinc-200 bg-zinc-50 p-2'>
      <div className='px-2 pt-1 pb-3'>
        <h1 className='truncate font-semibold'>{workspace.name}</h1>
        <p className='truncate text-xs text-zinc-600'>{organisation?.name}</p>
      </div>
      <NavItem place={{ kind: 'start' }} label='Home' />
      <NavItem place={{ kind: 'tasks' }} label='Tasks' badge={tasksWaiting[0]?.count} />
      <NavItem place={{ kind: 'saved' }} label='Saved' />
      <NavItem place={{ kind: 'scheduled' }} label='Scheduled' />
      {can(actor, 'member.list', workspaceTarget) && <NavItem place={{ kind: 'admin' }} label='Manage workspace' />}
      {can(actor, 'organisation.edit', { type: 'organisation', organisationId: workspace.organisation_id }) && (
        <NavItem place={{ kind: 'organisation' }} label='Manage organisation' />
      )}
      <NavItem place={{ kind: 'settings' }} label='Settings' />

      {groups.map((group) => (
        <RoomGroup key={group.title} title={group.title} rooms={group.rooms} />
      ))}
      <RoomGroup title={groups.length > 0 ? 'Other rooms' : 'Rooms'} rooms={ungrouped} />
      <RoomGroup title='Support' rooms={supportRooms} />
      {supportInbox.length > 0 && (
        <div className='flex flex-col'>
          <h3 className='px-2 pt-3 pb-1 text-xs font-semibold text-zinc-600'>Support inbox</h3>
          {supportInbox.map((conversation) => (
            <NavItem
              key={conversation.room_id}
              place={{ kind: 'room', roomId: conversation.room_id }}
              label={`${nameOf(conversation.user_id)}${conversation.waiting ? ' (waiting)' : ''}`}
              badge={conversation.unread}
            />
          ))}
        </div>
      )}
      <RoomGroup title='Rooms you have not joined' rooms={notJoined} />

      <div className='flex flex-col gap-1 px-2 pt-3'>
        {can(actor, 'room.create', workspaceTarget) &&
          (creatingRoom ? (
            <CreateRoomForm
              onDone={(roomId) => {
                setCreatingRoom(false)
                if (roomId) go({ kind: 'room', roomId })
              }}
            />
          ) : (
            <button
              className='text-left text-accent-700 hover:underline'
              type='button'
              onClick={() => {
                setCreatingRoom(true)
              }}
            >
              New room
            </button>
          ))}
        {can(actor, 'support.open', workspaceTarget) && (
          <button
            className='text-left text-accent-700 hover:underline'
            type='button'
            disabled={support.busy}
            onClick={() => void handleContactAdmins()}
          >
            Message the admins
          </button>
        )}
        <ErrorText error={support.error} />
        {hiddenCount > 0 && (
          <button
            className='text-left text-zinc-600 hover:underline'
            type='button'
            onClick={() => {
              setShowHidden(!showHidden)
            }}
          >
            {showHidden ? 'Leave out hidden rooms' : `Show ${hiddenCount} hidden`}
          </button>
        )}
      </div>
    </aside>
  )
}

export default Sidebar
