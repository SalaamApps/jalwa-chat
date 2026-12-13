import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomKind } from '@jalwa/shared/rooms'
import { Paperclip } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Badge } from '../components/ui/badge.tsx'
import { Button } from '../components/ui/button.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import formatTime from '../data/formatTime.ts'
import { useNavigation } from '../screens/NavigationContext.tsx'
import MessageContent from '../screens/room/MessageContent.tsx'
import ManagePage from './ManagePage.tsx'
import messageOf from './messageOf.ts'
import useOlderPages from './useOlderPages.ts'

// keep in sync with listArchive in the backend
type ArchiveEntry = {
  id: string
  room_name: string
  author_user_id: string
  content: string
  reason: string
  revised_by_user_id: string | null
  stored_file_ids: string[]
  created_at: string
}

// keep in sync with PAGE_SIZE in the backend's listArchive
const ENTRIES_PER_PAGE = 100
const EVERY_ROOM = 'every'

const REASON_WORDS = new Map([
  ['edited', 'Edited'],
  ['deleted', 'Deleted'],
  ['expired', 'Auto-deleted'],
  ['room_deleted', 'Room deleted'],
])

// One room's archive or every room's, newest first, with older entries a page at a time
const ArchiveList = ({ roomId }: { roomId: string | null }) => {
  const { workspace } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { items, error, loading, canShowOlder, showOlder } = useOlderPages<ArchiveEntry>({
    path: `/workspaces/${workspace.id}/archive${roomId ? `?roomId=${roomId}` : ''}`,
    field: 'entries',
    pageSize: ENTRIES_PER_PAGE,
  })

  const handleOpenFile = async (fileId: string) => {
    try {
      const { url } = await request<{ url: string }>(`/workspaces/${workspace.id}/archive/files/${fileId}`)
      window.open(url, '_blank', 'noopener')
    } catch (caught) {
      toast.error(messageOf(caught))
    }
  }

  if (error) return <p className='text-sm text-destructive'>{error}</p>
  if (!items) return <Skeleton className='h-40' />
  if (items.length === 0) return <p className='text-muted-foreground'>Nothing archived.</p>

  return (
    <>
      <ol className='flex flex-col divide-y rounded-lg border'>
        {items.map((entry) => (
          <li key={entry.id} className='flex flex-col gap-1.5 px-4 py-3'>
            <div className='flex flex-wrap items-center gap-x-2 gap-y-1 text-sm'>
              <span className='font-medium'>{nameOf(entry.author_user_id)}</span>
              <span className='text-muted-foreground'>in {entry.room_name}</span>
              <Badge variant='secondary'>{REASON_WORDS.get(entry.reason) ?? entry.reason}</Badge>
              {entry.revised_by_user_id && entry.revised_by_user_id !== entry.author_user_id && (
                <span className='text-muted-foreground'>by {nameOf(entry.revised_by_user_id)}</span>
              )}
              <time className='ml-auto text-muted-foreground' dateTime={entry.created_at}>
                {formatTime(entry.created_at)}
              </time>
            </div>
            {entry.content ? (
              <MessageContent content={entry.content} nameOf={nameOf} />
            ) : (
              <p className='text-sm text-muted-foreground'>No text.</p>
            )}
            {entry.stored_file_ids.length > 0 && (
              <div className='flex flex-wrap gap-2'>
                {entry.stored_file_ids.map((fileId, index) => (
                  <Button key={fileId} variant='outline' size='sm' onClick={() => void handleOpenFile(fileId)}>
                    <Paperclip /> File {index + 1}
                  </Button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {canShowOlder && (
        <div>
          <Button variant='outline' disabled={loading} onClick={() => void showOlder()}>
            Show older
          </Button>
        </div>
      )}
    </>
  )
}

/**
 * What messages said before they were edited, deleted, auto-deleted or went with their room, for the workspace's
 * admins. Kept for the organisation's retention period.
 */
const ArchivePage = () => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const [roomId, setRoomId] = useState(EVERY_ROOM)

  return (
    <ManagePage
      title='Archive'
      description='What messages said before they were edited, deleted or auto-deleted, or went with their room. Kept for the organisation’s retention period.'
      actions={
        <Select value={roomId} onValueChange={setRoomId}>
          <SelectTrigger className='w-56' aria-label='Room'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERY_ROOM}>Every room</SelectItem>
            {rooms.map((room) => (
              <SelectItem key={room.room_id} value={room.room_id}>
                {room.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <ArchiveList key={roomId} roomId={roomId === EVERY_ROOM ? null : roomId} />
    </ManagePage>
  )
}

export default ArchivePage
