import groupRoomsByLabel from '@jalwa/client/groupRoomsByLabel'
import useRoomGrouping from '@jalwa/hooks/useRoomGrouping'
import useTasksWaitingCount from '@jalwa/hooks/useTasksWaitingCount'
import can from '@jalwa/shared/permissions/can'
import { RoomKind } from '@jalwa/shared/rooms'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import useRoomList from '@jalwa/hooks/useRoomList'
import useSupportInbox from '@jalwa/hooks/useSupportInbox'
import { useState } from 'react'

import { type Place, useNavigation } from './NavigationContext.tsx'
import request from '../api/request.ts'
import ErrorText from '../components/ErrorText.tsx'
import useAction from '../components/useAction.ts'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import CreateRoomForm from './room/CreateRoomForm.tsx'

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
          label={`${room.pinned ? '★ ' : ''}${room.mentioned ? '@ ' : ''}${room.name}${room.muted_until && new Date(room.muted_until) > new Date() ? ' (muted)' : ''}`}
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
  const {
    data: rooms,
    isLoading: isLoadingRooms,
    error: roomsError,
  } = useRoomList({ userId: me.user.id, workspaceId: workspace.id })
  const { data: supportInbox } = useSupportInbox({ userId: me.user.id, workspaceId: workspace.id })
  const groupLabels = useRoomGrouping({
    userId: me.user.id,
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  })
  const tasksWaiting = useTasksWaitingCount({ userId: me.user.id, workspaceId: workspace.id })

  const visible = rooms.filter((room) => showHidden || !room.hidden)
  const joined = visible.filter((room) => room.joined && room.kind === RoomKind.room)
  const supportRooms = visible.filter((room) => room.kind === RoomKind.support)
  const notJoined = visible.filter((room) => !room.joined && room.kind === RoomKind.room)
  const hiddenCount = rooms.filter((room) => room.hidden).length

  const { groups, ungrouped } = groupRoomsByLabel(joined, groupLabels)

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
      <NavItem place={{ kind: 'tasks' }} label='Tasks' badge={tasksWaiting} />
      <NavItem place={{ kind: 'saved' }} label='Saved' />
      <NavItem place={{ kind: 'scheduled' }} label='Scheduled' />
      {can(actor, 'member.list', workspaceTarget) && <NavItem place={{ kind: 'admin' }} label='Manage workspace' />}
      {can(actor, 'organisation.edit', { type: 'organisation', organisationId: workspace.organisation_id }) && (
        <NavItem place={{ kind: 'organisation' }} label='Manage organisation' />
      )}
      <NavItem place={{ kind: 'settings' }} label='Settings' />

      {groups.map((group) => (
        <RoomGroup key={group.label.id} title={group.label.name} rooms={group.rooms} />
      ))}
      {roomsError && <p className='px-2 text-red-700'>The rooms could not be read: {roomsError.message}</p>}
      {isLoadingRooms && <p className='px-2 text-zinc-600'>Loading rooms…</p>}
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
