import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { RoomHistory } from '@jalwa/shared/rooms'
import { useEffect, useState } from 'react'

import HistorySwitch from './HistorySwitch.tsx'
import request from '../api/request.ts'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Input } from '../components/ui/input.tsx'

type Props = {
  workspaceId: string
  // Workspace admins see everyone in it; others only the people they share a room with
  canListWorkspace: boolean
  // Names of the people this browser has synced, by id
  knownNamesById: Map<string, string>
  memberIds: ReadonlySet<string>
  onAdd: (userId: string, history: RoomHistory) => void
  onClose: () => void
}

/**
 * Adds people to a room one click each: for a workspace admin from everyone in it, read from the backend, and for a
 * room admin from the people they share a room with. Someone added leaves the list at once, so a second click doesn't
 * add them twice while the room syncs.
 */
// Rows drawn at once, as a big workspace has thousands; typing narrows the rest
const PEOPLE_SHOWN = 50

const AddMembersDialog = ({ workspaceId, canListWorkspace, knownNamesById, memberIds, onAdd, onClose }: Props) => {
  const [search, setSearch] = useState('')
  const [history, setHistory] = useState(RoomHistory.full)
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const [workspaceNamesById, setWorkspaceNamesById] = useState<Map<string, string> | null>(null)
  const query = search.trim().toLowerCase()
  const shown = [...(workspaceNamesById ?? knownNamesById)]
    .filter(([id, name]) => !memberIds.has(id) && !added.has(id) && name.toLowerCase().includes(query))
    .toSorted(([, a], [, b]) => a.localeCompare(b))

  useEffect(() => {
    if (!canListWorkspace) return
    let isCurrent = true
    request<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`).then(
      ({ members }) => {
        if (isCurrent) setWorkspaceNamesById(new Map(members.map((member) => [member.id, member.name ?? 'Someone'])))
      },
      // The people this browser knows still show
      (error: unknown) => {
        console.error('[ROOM] Could not list the workspace’s people', error)
      },
    )
    return () => {
      isCurrent = false
    }
  }, [canListWorkspace, workspaceId])

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Add people</DialogTitle>
          <DialogDescription>
            {canListWorkspace
              ? 'Anyone in the workspace. Invite someone new from Manage first.'
              : 'People you share a room with.'}
          </DialogDescription>
        </DialogHeader>
        <HistorySwitch value={history} onChange={setHistory} />
        <Input
          aria-label='Search people'
          placeholder='Search people'
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <ul className='-mx-1 flex max-h-80 flex-col overflow-y-auto'>
          {shown.slice(0, PEOPLE_SHOWN).map(([id, name]) => (
            <li key={id} className='flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted'>
              <InitialsAvatar name={name} className='size-8 text-xs' />
              <span className='min-w-0 flex-1 truncate text-sm'>{name}</span>
              <Button
                size='sm'
                variant='outline'
                aria-label={`Add ${name}`}
                onClick={() => {
                  setAdded((before) => new Set([...before, id]))
                  onAdd(id, history)
                }}
              >
                Add
              </Button>
            </li>
          ))}
          {shown.length > PEOPLE_SHOWN && (
            <li className='px-2 py-3 text-center text-sm text-muted-foreground'>
              Type a name to find the other {shown.length - PEOPLE_SHOWN}.
            </li>
          )}
          {shown.length === 0 && (
            <li className='px-2 py-6 text-center text-sm text-muted-foreground'>
              {query ? 'Nobody by that name.' : 'Everyone you can add is in the room.'}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

export default AddMembersDialog
