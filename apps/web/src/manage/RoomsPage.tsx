import useLabels from '@jalwa/hooks/useLabels'
import can from '@jalwa/shared/permissions/can'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { Link, useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Badge } from '../components/ui/badge.tsx'
import { Button } from '../components/ui/button.tsx'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import useRequest from '../components/useRequest.ts'
import formatTime from '../data/formatTime.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import NewRoomDialog from '../rooms/NewRoomDialog.tsx'
import ManagePage from './ManagePage.tsx'

// keep in sync with listWorkspaceRooms in the backend
type WorkspaceRoom = {
  id: string
  name: string
  description: string | null
  post_permission: RoomPostPermission
  audience: RoomAudience
  auto_delete_hours: number | null
  delete_at: string | null
  last_message_at: string | null
  member_count: number
  label_ids: string[]
  person_label_ids: string[]
}

const HOURS_PER_DAY = 24

const autoDeleteWordsOf = (hours: number | null) => {
  if (!hours) return 'Off'
  if (hours % HOURS_PER_DAY === 0) return `After ${(hours / HOURS_PER_DAY).toLocaleString()} days`
  return `After ${hours.toLocaleString()} hours`
}

/**
 * Every room of the workspace for its admins, joined or not, with who is in it and how it is set up. Opening one goes
 * to the room, where its details are.
 */
const RoomsPage = () => {
  const { actor, workspace } = useWorkspace()
  const navigate = useNavigate()
  const { data, error } = useRequest<{ rooms: WorkspaceRoom[] }>(`/workspaces/${workspace.id}/rooms`)
  const { labels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const [query, setQuery] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const canCreate = can(actor, 'room.create', {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  })

  const labelNameById = useMemo(() => new Map(labels.map((label) => [label.id, label.name])), [labels])
  const namesOf = (ids: string[]) => ids.flatMap((id) => labelNameById.get(id) ?? []).join(', ')

  const shown = useMemo(() => {
    const words = query.trim().toLocaleLowerCase()
    const rooms = data?.rooms ?? []
    return words ? rooms.filter((room) => room.name.toLocaleLowerCase().includes(words)) : rooms
  }, [data, query])

  const handleCreated = (roomId: string) => {
    setIsCreating(false)
    void navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId: workspace.id, roomId } })
  }

  return (
    <ManagePage
      title='Rooms'
      description='Every room of the workspace, with who is in it and how it is set up.'
      actions={
        canCreate && (
          <Button
            onClick={() => {
              setIsCreating(true)
            }}
          >
            New room
          </Button>
        )
      }
    >
      <InputGroup className='max-w-sm'>
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          aria-label='Search rooms'
          placeholder='Search by name'
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
          }}
        />
      </InputGroup>

      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!data && !error && <Skeleton className='h-40' />}
      {data && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className='max-md:hidden'>People</TableHead>
              <TableHead className='max-md:hidden'>Labels</TableHead>
              <TableHead className='max-md:hidden'>Who can post</TableHead>
              <TableHead className='max-md:hidden'>Last message</TableHead>
              <TableHead className='max-md:hidden'>Auto-delete</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className='py-8 text-center text-muted-foreground'>
                  {query ? 'No room has that name.' : 'No rooms yet.'}
                </TableCell>
              </TableRow>
            )}
            {shown.map((room) => (
              <TableRow key={room.id}>
                <TableCell className='max-w-72'>
                  <Link
                    to='/w/$workspaceId/rooms/$roomId'
                    params={{ workspaceId: workspace.id, roomId: room.id }}
                    className='block truncate font-medium hover:underline'
                  >
                    {room.name}
                  </Link>
                  {room.description && <span className='block truncate text-muted-foreground'>{room.description}</span>}
                  {/* A phone-sized screen has no room for the other columns, so the row says the main ones here */}
                  <span className='block truncate text-muted-foreground md:hidden'>
                    {room.member_count === 1 ? '1 person' : `${room.member_count.toLocaleString()} people`}
                    {room.post_permission === RoomPostPermission.admins ? ' · Admins post' : ''}
                    {room.last_message_at ? ` · ${formatTime(room.last_message_at)}` : ''}
                  </span>
                </TableCell>
                <TableCell className='max-md:hidden'>
                  {room.member_count.toLocaleString()}
                  {room.audience === RoomAudience.workspace && (
                    <Badge variant='secondary' className='ml-2'>
                      Everyone
                    </Badge>
                  )}
                </TableCell>
                <TableCell className='max-md:hidden max-w-56'>
                  <span className='block truncate'>{namesOf(room.label_ids)}</span>
                  {room.person_label_ids.length > 0 && (
                    <span className='block truncate text-muted-foreground'>
                      Brings in {namesOf(room.person_label_ids)}
                    </span>
                  )}
                </TableCell>
                <TableCell className='max-md:hidden'>
                  {room.post_permission === RoomPostPermission.admins ? 'Admins' : 'Everyone'}
                </TableCell>
                <TableCell className='max-md:hidden text-muted-foreground'>
                  {room.last_message_at ? formatTime(room.last_message_at) : 'None yet'}
                </TableCell>
                <TableCell className='max-md:hidden'>
                  {autoDeleteWordsOf(room.auto_delete_hours)}
                  {room.delete_at && (
                    <span className='block text-muted-foreground'>Room goes {formatTime(room.delete_at)}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {isCreating && (
        <NewRoomDialog
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          onCreated={handleCreated}
          onClose={() => {
            setIsCreating(false)
          }}
        />
      )}
    </ManagePage>
  )
}

export default RoomsPage
