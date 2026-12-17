import formatListTime from '@jalwa/client/formatListTime'
import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import { isMutedAt } from '@jalwa/client/mutes'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import { hasUnread } from '@jalwa/client/roomListItemsOf'
import isTaskDueSoon from '@jalwa/client/taskDueSoon'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { BellOff, EllipsisVertical, Flag, Megaphone, Pin, Timer } from 'lucide-react'
import { memo } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import UnreadBadges from './UnreadBadges.tsx'
import type useRoomActions from './useRoomActions.ts'

// A mute from the menu lasts a school day, as the phone's swipe does
const MUTE_MS = 8 * 60 * 60 * 1000 // 8 hours

type Props = {
  room: RoomListRow
  workspaceId: string
  userId: string
  nameOf: (userId: string) => string
  // The colour of the room's first label, for its avatar
  color: string | null
  now: Date
  // "Priya is typing…" while someone types here, in place of the last message
  typing: string | null
  actions: ReturnType<typeof useRoomActions>
}

const firstNameOf = (name: string) => name.split(/\s+/)[0] ?? name

// "Sender: text" for the last message, or the room's description before anyone writes
const previewOf = ({ room, userId, nameOf }: Pick<Props, 'room' | 'userId' | 'nameOf'>) => {
  if (!room.last_message_id) return { sender: null, text: room.description || 'No messages yet' }

  const text = messagePreviewOf(
    {
      content: room.last_content,
      attachmentKind: room.last_attachment_kind,
      attachmentCount: room.last_attachment_count,
      attachmentName: room.last_attachment_name,
      attachmentDurationMs: room.last_attachment_duration_ms,
      pollQuestion: room.last_poll_question,
      eventTitle: room.last_event_title,
      hasTask: Boolean(room.last_has_task),
    },
    nameOf,
  )
  const sender = room.last_author_user_id === userId ? 'You' : firstNameOf(nameOf(room.last_author_user_id ?? ''))
  return { sender, text }
}

/**
 * A room in the sidebar, as the phone's list shows it: its avatar, name and marks, when the last message came, who
 * wrote it and what it says, a flag while a task waits on the person, red once one is due within two hours, and what
 * is unread. Its menu marks it read, pins, mutes or hides it.
 */
const RoomRow = ({ room, workspaceId, userId, nameOf, color, now, typing, actions }: Props) => {
  const isMuted = isMutedAt(room, now)
  const isUnread = hasUnread(room)
  const preview = previewOf({ room, userId, nameOf })
  const time = room.last_created_at ? formatListTime(new Date(room.last_created_at), now) : ''

  return (
    <div className='group/room relative'>
      <Link
        to='/w/$workspaceId/rooms/$roomId'
        params={{ workspaceId, roomId: room.room_id }}
        className='flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent'
      >
        <InitialsAvatar name={room.name} color={color} className='size-9 text-xs' />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='flex items-center gap-1'>
            <span className={cn('truncate text-sm', isUnread ? 'font-semibold' : 'font-medium')}>{room.name}</span>
            {room.post_permission === RoomPostPermission.admins && (
              <Megaphone aria-label='Only admins post' className='size-3 shrink-0 text-muted-foreground' />
            )}
            {room.auto_delete_hours !== null && (
              <Timer aria-label='Messages delete themselves' className='size-3 shrink-0 text-muted-foreground' />
            )}
            {isMuted && <BellOff aria-label='Muted' className='size-3 shrink-0 text-muted-foreground' />}
            <span
              className={cn(
                'ml-auto shrink-0 pl-1 text-xs group-hover/room:invisible group-has-[[data-state=open]]/room:invisible',
                isUnread && !isMuted ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              {time}
            </span>
          </span>
          <span className='flex items-center gap-2'>
            <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
              {typing ? <span className='text-primary'>{typing}</span> : <PreviewText room={room} preview={preview} />}
            </span>
            {Boolean(room.pinned) && !isUnread && (
              <Pin aria-label='Pinned' className='size-3 shrink-0 text-muted-foreground' />
            )}
            {room.waiting_tasks > 0 &&
              (isTaskDueSoon(room.waiting_task_due_at, now) ? (
                <Flag aria-label='Task due soon' className='size-3.5 shrink-0 text-destructive' />
              ) : (
                <Flag aria-label='Task to do' className='size-3.5 shrink-0 text-muted-foreground' />
              ))}
            <UnreadBadges
              unread={room.unread}
              isMentioned={Boolean(room.mentioned)}
              isMarkedUnread={Boolean(room.marked_unread)}
              isMuted={isMuted}
            />
          </span>
        </span>
      </Link>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant='ghost'
            size='icon-xs'
            aria-label={`More for ${room.name}`}
            className='absolute top-1.5 right-1.5 opacity-0 group-hover/room:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
          >
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end'>
          {isUnread ? (
            <DropdownMenuItem
              onSelect={() => {
                actions.markRead(room)
              }}
            >
              Mark as read
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() => {
                actions.markUnread(room)
              }}
            >
              Mark as unread
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              actions.setPinned(room, !room.pinned)
            }}
          >
            {room.pinned ? 'Unpin' : 'Pin to the top'}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actions.muteUntil(room, isMuted ? null : new Date(Date.now() + MUTE_MS).toISOString())
            }}
          >
            {isMuted ? 'Unmute' : 'Mute for 8 hours'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              actions.setHidden(room, !room.hidden)
            }}
          >
            {room.hidden ? 'Show in the list' : 'Hide from the list'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

// Memoised, as typing in one room re-renders the list
export default memo(RoomRow)

const PreviewText = ({ room, preview }: { room: RoomListRow; preview: ReturnType<typeof previewOf> }) => {
  if (room.draft) {
    return (
      <>
        <span className='text-destructive'>Draft: </span>
        {room.draft}
      </>
    )
  }

  return (
    <>
      {preview.sender && <span className='text-foreground'>{preview.sender}: </span>}
      {preview.text}
    </>
  )
}
