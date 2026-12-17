import nextRoomListChangeOf from '@jalwa/client/nextRoomListChangeOf'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import roomListItemsOf from '@jalwa/client/roomListItemsOf'
import useCallAt from '@jalwa/hooks/useCallAt'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useRoomGrouping from '@jalwa/hooks/useRoomGrouping'
import useRoomList from '@jalwa/hooks/useRoomList'
import useSupportInbox from '@jalwa/hooks/useSupportInbox'
import useTasksWaitingCount from '@jalwa/hooks/useTasksWaitingCount'
import can from '@jalwa/shared/permissions/can'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { Bookmark, ChevronDown, Clock, ListTodo, MessageCircleQuestion, Plus, Search } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import request from '../api/request.ts'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import useAction from '../components/useAction.ts'
import { useTyping } from '../data/TypingContext.tsx'
import RoomRow from '../rooms/RoomRow.tsx'
import UnreadBadges from '../rooms/UnreadBadges.tsx'
import useRoomActions from '../rooms/useRoomActions.ts'
import NewRoomDialog from '../rooms/NewRoomDialog.tsx'
import { useWorkspace } from './WorkspaceContext.tsx'

// The chat side of the sidebar: the person's own lists, then their rooms in sections, then the support inbox
const ChatNav = () => {
  const { me, actor, workspace } = useWorkspace()
  const userId = me.user.id
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  } as const
  const navigate = useNavigate()
  const { typingUserIds } = useTyping()
  const actions = useRoomActions(userId)
  const support = useAction()

  const rooms = useRoomList({ userId, workspaceId: workspace.id })
  const inbox = useSupportInbox({ userId, workspaceId: workspace.id })
  const tasksWaiting = useTasksWaitingCount({ userId, workspaceId: workspace.id })
  const { nameOf } = usePeopleNames(workspace.id)
  const { roomLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const groupLabels = useRoomGrouping({ userId, organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { roomSort } = usePreferences()

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [showHidden, setShowHidden] = useState(false)
  const [creatingRoom, setCreatingRoom] = useState(false)

  // Grey counts turn back to the accent when a mute runs out, and a task's flag turns red two hours before it's due,
  // without waiting for the rows to change
  const [now, setNow] = useState(() => new Date())
  const nextChange = useMemo(() => nextRoomListChangeOf(rooms.data, now), [rooms.data, now])
  useCallAt(
    nextChange,
    useCallback(() => {
      setNow(new Date())
    }, []),
  )

  const labelsById = useMemo(() => new Map(roomLabels.map((label) => [label.id, label])), [roomLabels])
  const { items, counts } = roomListItemsOf(rooms.data, {
    filter: 'all',
    groupLabels,
    collapsed,
    showHidden,
    sort: roomSort,
  })

  // Alt+Up and Alt+Down move to the room above or below in the list, as in other chat apps
  const { roomId: openRoomId } = useParams({ strict: false })
  const roomOrder = useRef<string[]>([])
  useEffect(() => {
    roomOrder.current = items.flatMap((item) => (item.type === 'header' ? [] : [item.room.room_id]))
  })
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      // A dialog has its own keys, and in text of several lines Option+↑ and Option+↓ move between paragraphs on a Mac
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('[role="dialog"], [role="alertdialog"]')) return
      if (target instanceof HTMLTextAreaElement && target.value.includes('\n')) return
      const order = roomOrder.current
      const index = openRoomId ? order.indexOf(openRoomId) : -1
      const next = event.key === 'ArrowDown' ? order[index + 1] : order[index === -1 ? order.length - 1 : index - 1]
      if (!next) return
      event.preventDefault()
      void navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId: workspace.id, roomId: next } })
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openRoomId, navigate, workspace.id])

  const typingIn = (roomId: string) => {
    const typing = typingUserIds(roomId).filter((typingId) => typingId !== userId)
    if (typing.length === 0) return null
    const names = typing.map((typingId) => nameOf(typingId).split(' ')[0]).join(', ')
    return `${names} ${typing.length === 1 ? 'is' : 'are'} typing…`
  }

  const handleToggleSection = (groupKey: string) => {
    const next = new Set(collapsed)
    if (next.has(groupKey)) next.delete(groupKey)
    else next.add(groupKey)
    setCollapsed(next)
  }

  const handleMessageAdmins = () =>
    support.run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/support`, {
        method: 'POST',
      })
      await navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId: workspace.id, roomId: room.id } })
    })

  return (
    <nav aria-label='Rooms' className='flex flex-col gap-0.5 px-2 pb-2'>
      <NavLink to='/w/$workspaceId/search' workspaceId={workspace.id} icon={<Search />}>
        Search
      </NavLink>
      <NavLink to='/w/$workspaceId/tasks' workspaceId={workspace.id} icon={<ListTodo />} badge={tasksWaiting}>
        Tasks
      </NavLink>
      <NavLink to='/w/$workspaceId/saved' workspaceId={workspace.id} icon={<Bookmark />}>
        Saved
      </NavLink>
      <NavLink to='/w/$workspaceId/scheduled' workspaceId={workspace.id} icon={<Clock />}>
        Scheduled
      </NavLink>

      {rooms.isLoading && (
        <div className='flex flex-col gap-2 px-2 pt-4'>
          <Skeleton className='h-9' />
          <Skeleton className='h-9' />
          <Skeleton className='h-9' />
        </div>
      )}
      {rooms.error && <p className='px-2 pt-4 text-sm text-destructive'>The rooms could not be read.</p>}

      {items.map((item) =>
        item.type === 'header' ? (
          <button
            key={item.key}
            type='button'
            aria-expanded={!item.isCollapsed}
            className='mt-3 flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:text-foreground'
            onClick={() => {
              handleToggleSection(item.groupKey)
            }}
          >
            <ChevronDown className={`size-3.5 transition-transform ${item.isCollapsed ? '-rotate-90' : ''}`} />
            <span className='truncate'>{item.title}</span>
            {item.isCollapsed && item.unread > 0 && <span className='ml-auto text-primary'>{item.unread}</span>}
          </button>
        ) : (
          <RoomRow
            key={item.key}
            room={item.room}
            workspaceId={workspace.id}
            userId={userId}
            nameOf={nameOf}
            color={labelsById.get(parseJsonColumn<string[]>(item.room.label_ids, [])[0] ?? '')?.color ?? null}
            now={now}
            typing={typingIn(item.room.room_id)}
            actions={actions}
          />
        ),
      )}

      {inbox.data.length > 0 && (
        <>
          <h3 className='mt-3 flex h-7 items-center px-2 text-xs font-semibold text-muted-foreground'>Support inbox</h3>
          {inbox.data.map((conversation) => (
            <Link
              key={conversation.room_id}
              to='/w/$workspaceId/rooms/$roomId'
              params={{ workspaceId: workspace.id, roomId: conversation.room_id }}
              className='flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent'
            >
              <InitialsAvatar name={nameOf(conversation.user_id)} className='size-9 text-xs' />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate text-sm font-medium'>{nameOf(conversation.user_id)}</span>
                {Boolean(conversation.waiting) && <span className='text-xs text-primary'>Waiting for an answer</span>}
              </span>
              <UnreadBadges unread={conversation.unread} isMentioned={false} isMarkedUnread={false} isMuted={false} />
            </Link>
          ))}
        </>
      )}

      <div className='mt-3 flex flex-col items-start gap-0.5'>
        {can(actor, 'room.create', workspaceTarget) && (
          <Button
            variant='ghost'
            size='sm'
            className='w-full justify-start'
            onClick={() => {
              setCreatingRoom(true)
            }}
          >
            <Plus /> New room
          </Button>
        )}
        {can(actor, 'support.open', workspaceTarget) && (
          <Button
            variant='ghost'
            size='sm'
            className='w-full justify-start'
            disabled={support.busy}
            onClick={() => void handleMessageAdmins()}
          >
            <MessageCircleQuestion /> Message the admins
          </Button>
        )}
        {support.error && (
          <p role='alert' className='px-2 text-sm text-destructive'>
            {support.error}
          </p>
        )}
        {counts.hidden > 0 && (
          <Button
            variant='link'
            size='sm'
            className='text-muted-foreground'
            onClick={() => {
              setShowHidden(!showHidden)
            }}
          >
            {showHidden ? 'Leave out hidden rooms' : `Show ${counts.hidden} hidden`}
          </Button>
        )}
      </div>

      {creatingRoom && (
        <NewRoomDialog
          organisationId={workspace.organisation_id}
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          onCreated={(roomId) => {
            setCreatingRoom(false)
            void navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId: workspace.id, roomId } })
          }}
          onClose={() => {
            setCreatingRoom(false)
          }}
        />
      )}
    </nav>
  )
}

export default ChatNav

type NavLinkProps = {
  to: '/w/$workspaceId/search' | '/w/$workspaceId/tasks' | '/w/$workspaceId/saved' | '/w/$workspaceId/scheduled'
  workspaceId: string
  icon: ReactNode
  badge?: number
  children: ReactNode
}

const NavLink = ({ to, workspaceId, icon, badge = 0, children }: NavLinkProps) => (
  <Link
    to={to}
    params={{ workspaceId }}
    className='flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground'
  >
    {icon}
    <span className='flex-1 truncate'>{children}</span>
    {badge > 0 && <span className='text-xs font-semibold text-primary'>{badge}</span>}
  </Link>
)
