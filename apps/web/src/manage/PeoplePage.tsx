import {
  healthWordsOf,
  memberNameOf,
  peopleOf,
  roleChipsOf,
  roleWordsOf,
  type WorkspaceMember,
} from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import can from '@jalwa/shared/permissions/can'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { memo, useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import formatTime from '../data/formatTime.ts'
import request from '../api/request.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import BulkChangeDialog from './BulkChangeDialog.tsx'
import { useConfirm } from '../components/ConfirmContext.tsx'
import InviteDialog from './InviteDialog.tsx'
import ManagedAccountDialog from './ManagedAccountDialog.tsx'
import ManagePage from './ManagePage.tsx'
import messageOf from '../components/messageOf.ts'
import type { PeopleSearch } from './peopleSearch.ts'
import PersonLabels from './PersonLabels.tsx'
import PersonMenu from './PersonMenu.tsx'
import RoleDialog from './RoleDialog.tsx'
import SlipsDialog, { type NamedSlip, type Slip } from './SlipsDialog.tsx'
import useLeaveGuard from './useLeaveGuard.ts'
import useWorkspaceMembers, { useWorkspaceInvites } from './useWorkspaceMembers.ts'
import WaitingInvites from './WaitingInvites.tsx'

const ROUTE_ID = '/_app/w/$workspaceId/manage/people'
const ANY = 'any'
// shortcut: a bulk change runs in a job with no status to wait on, so the table reads again after these; a status
// route would let it wait for the end instead
const READ_AGAIN_AFTER_BULK_MS = [3 * 1000, 10 * 1000] // 3 and 10 secs

type Dialogs = 'invite' | 'managed' | 'bulk' | null

type RowProps = {
  member: WorkspaceMember
  labelNames: string
  isSelected: boolean
  canLabel: boolean
  onSelect: (userId: string, isSelected: boolean) => void
  onLabels: (userId: string) => void
  onChangeRole: (userId: string) => void
  onChanged: () => void
  onSlips: (slips: NamedSlip[]) => void
}

const PersonRow = memo(
  ({ member, labelNames, isSelected, canLabel, onSelect, onLabels, onChangeRole, onChanged, onSlips }: RowProps) => {
    const { workspace } = useWorkspace()
    const health = healthWordsOf(member)

    return (
      <TableRow data-state={isSelected ? 'selected' : undefined}>
        <TableCell>
          <Checkbox
            aria-label={`Select ${memberNameOf(member)}`}
            checked={isSelected}
            onCheckedChange={(checked) => {
              onSelect(member.id, checked === true)
            }}
          />
        </TableCell>
        <TableCell className='max-w-72'>
          <Link
            to='/w/$workspaceId/manage/people/$userId'
            params={{ workspaceId: workspace.id, userId: member.id }}
            className='block truncate font-medium hover:underline'
          >
            {memberNameOf(member)}
          </Link>
          {member.name && (
            <span className='block truncate text-muted-foreground'>
              {member.email ?? (member.username && `@${member.username}`)}
            </span>
          )}
          {/* A phone-sized screen has no room for the other columns, so the row says them here */}
          <span className='block truncate text-muted-foreground md:hidden'>
            {[roleWordsOf(member), labelNames, health].filter(Boolean).join(' · ')}
          </span>
        </TableCell>
        <TableCell className='text-muted-foreground max-md:hidden'>{roleWordsOf(member)}</TableCell>
        <TableCell className='max-w-56 truncate max-md:hidden'>{labelNames}</TableCell>
        <TableCell className='max-md:hidden'>
          <span className={health ? 'text-destructive' : undefined}>{health ?? 'Gets messages'}</span>
          {member.health.lastSeenAt && (
            <span className='block text-muted-foreground'>Seen {formatTime(member.health.lastSeenAt)}</span>
          )}
        </TableCell>
        <TableCell className='text-right'>
          <PersonMenu
            member={member}
            canLabel={canLabel}
            onLabels={() => {
              onLabels(member.id)
            }}
            onChangeRole={() => {
              onChangeRole(member.id)
            }}
            onChanged={onChanged}
            onSlips={onSlips}
          />
        </TableCell>
      </TableRow>
    )
  },
)

/**
 * Everyone in the workspace, for its admins: a table to search, filter and sort, all kept in the address, with quick
 * fixes from each row and changes to several people at once. Opening a name goes to their own page.
 */
const PeoplePage = () => {
  const { actor, workspace } = useWorkspace()
  const search: PeopleSearch = useSearch({ from: ROUTE_ID })
  const navigate = useNavigate({ from: '/w/$workspaceId/manage/people' })
  const { members, error, reload } = useWorkspaceMembers(workspace.id)
  const invites = useWorkspaceInvites(workspace.id)
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const [query, setQuery] = useState(search.q ?? '')
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set())
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [labelsForId, setLabelsForId] = useState<string | null>(null)
  const [roleForId, setRoleForId] = useState<string | null>(null)
  const [slips, setSlips] = useState<NamedSlip[]>([])
  const [resetDone, setResetDone] = useState<number | null>(null)
  const confirm = useConfirm()
  useLeaveGuard(resetDone !== null || slips.length > 0)
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId: workspace.id } as const
  const canLabel = can(actor, 'label.manage', target)
  const canInvite = can(actor, 'member.invite', target)

  const updateSearch = (change: Partial<PeopleSearch>) => {
    void navigate({ search: (current) => ({ ...current, ...change }), replace: true })
  }

  const shown = useMemo(() => {
    if (!members) return []
    const filtered = peopleOf(members, { query: search.q ?? '', filter: search.show ?? 'everyone' })
      .filter((member) => !search.label || member.label_ids.includes(search.label))
      .filter((member) => !search.health || member.health.status === search.health)
    if (search.sort !== 'seen') return filtered
    // Longest unseen first, so the people likely to miss messages come to the top
    return filtered.toSorted((first, second) =>
      (first.health.lastSeenAt ?? '').localeCompare(second.health.lastSeenAt ?? ''),
    )
  }, [members, search.q, search.show, search.label, search.health, search.sort])

  const labelNamesById = useMemo(() => new Map(peopleLabels.map((label) => [label.id, label.name])), [peopleLabels])
  const selected = (members ?? []).filter((member) => selectedIds.has(member.id))
  const shownSelected = shown.filter((member) => selectedIds.has(member.id)).length
  const labelsFor = members?.find((member) => member.id === labelsForId) ?? null
  const roleFor = members?.find((member) => member.id === roleForId) ?? null

  const handleSelect = useCallback((userId: string, isSelected: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (isSelected) next.add(userId)
      else next.delete(userId)
      return next
    })
  }, [])
  const handleSelectShown = (isSelected: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      for (const member of shown) {
        if (isSelected) next.add(member.id)
        else next.delete(member.id)
      }
      return next
    })
  }

  const selectedManaged = selected.filter((member) => member.managed)

  // One at a time, as each new password takes the backend a moment to hash, keeping every slip made even if one fails
  const handleResetPasswords = async () => {
    const count = selectedManaged.length
    const isConfirmed = await confirm({
      title: count === 1 ? 'Reset 1 password?' : `Reset ${count.toLocaleString()} passwords?`,
      description:
        'Their old passwords stop working, and they’re signed out everywhere. You get new slips to print or copy.',
      confirmLabel: 'Reset passwords',
      isDestructive: true,
    })
    if (!isConfirmed) return

    const made: NamedSlip[] = []
    setResetDone(0)
    try {
      for (const member of selectedManaged) {
        const { slip } = await request<{ slip: Slip }>(
          `/organisations/${workspace.organisation_id}/members/${member.id}/password-reset`,
          { method: 'POST' },
        )
        made.push({ ...slip, name: memberNameOf(member) })
        setResetDone(made.length)
      }
    } catch (error) {
      toast.error(`Reset ${made.length.toLocaleString()} of ${count.toLocaleString()} passwords`, {
        description: messageOf(error),
      })
    } finally {
      setResetDone(null)
      setSlips(made)
    }
  }

  const isFiltered = Boolean(search.q ?? search.show ?? search.label ?? search.health)

  return (
    <ManagePage
      title='People'
      description={members && `${members.length.toLocaleString()} in ${workspace.name}`}
      actions={
        <>
          {can(actor, 'member.manage_accounts', target) && (
            <Button
              variant='outline'
              onClick={() => {
                setDialog('managed')
              }}
            >
              New managed account
            </Button>
          )}
          {canInvite && (
            <Button
              onClick={() => {
                setDialog('invite')
              }}
            >
              Invite
            </Button>
          )}
        </>
      }
    >
      <div className='flex flex-wrap items-center gap-2'>
        <InputGroup className='w-64'>
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            aria-label='Search people'
            placeholder='Search by name, email or username'
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              updateSearch({ q: event.target.value || undefined })
            }}
          />
        </InputGroup>
        <Select
          value={search.show ?? 'everyone'}
          onValueChange={(show) => {
            updateSearch({ show: show === 'everyone' ? undefined : (show as PeopleSearch['show']) })
          }}
        >
          <SelectTrigger aria-label='Who to show'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='everyone'>Everyone</SelectItem>
            <SelectItem value='guests'>Guests</SelectItem>
            <SelectItem value='suspended'>Suspended</SelectItem>
            {roleChipsOf(members ?? []).map((chip) => (
              <SelectItem key={chip.filter} value={chip.filter}>
                {chip.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {peopleLabels.length > 0 && (
          <Select
            value={search.label ?? ANY}
            onValueChange={(label) => {
              updateSearch({ label: label === ANY ? undefined : label })
            }}
          >
            <SelectTrigger aria-label='Filter by label'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any label</SelectItem>
              {peopleLabels.map((label) => (
                <SelectItem key={label.id} value={label.id}>
                  {label.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={search.health ?? ANY}
          onValueChange={(health) => {
            updateSearch({ health: health === ANY ? undefined : (health as PeopleSearch['health']) })
          }}
        >
          <SelectTrigger aria-label='Filter by status'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any status</SelectItem>
            <SelectItem value='no_app'>No app</SelectItem>
            <SelectItem value='notifications_off'>Notifications off</SelectItem>
            <SelectItem value='inactive'>Not seen lately</SelectItem>
          </SelectContent>
        </Select>
        {isFiltered && (
          <Button
            variant='ghost'
            onClick={() => {
              setQuery('')
              void navigate({ search: { sort: search.sort }, replace: true })
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {selected.length > 0 && (
        <div
          role='toolbar'
          aria-label='Selected people'
          className='flex flex-wrap items-center gap-2 rounded-lg bg-foreground py-1 pr-1 pl-3 text-background'
        >
          <span className='mr-auto font-medium'>{selected.length.toLocaleString()} selected</span>
          <Button
            variant='secondary'
            onClick={() => {
              setDialog('bulk')
            }}
          >
            Change labels and rooms
          </Button>
          {selectedManaged.length > 0 && can(actor, 'member.manage_accounts', target) && (
            <Button variant='secondary' disabled={resetDone !== null} onClick={() => void handleResetPasswords()}>
              {resetDone === null
                ? `Reset ${selectedManaged.length === 1 ? 'password' : `${selectedManaged.length.toLocaleString()} passwords`}`
                : `Resetting… ${resetDone.toLocaleString()} of ${selectedManaged.length.toLocaleString()}`}
            </Button>
          )}
          <Button
            variant='ghost'
            className='hover:bg-background/10 hover:text-background'
            onClick={() => {
              setSelectedIds(new Set())
            }}
          >
            Clear
          </Button>
        </div>
      )}

      {error && <p className='text-sm text-destructive'>{error}</p>}

      <div className='rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='w-10'>
                <Checkbox
                  aria-label='Select everyone shown'
                  checked={
                    shown.length > 0 && shownSelected === shown.length ? true : shownSelected > 0 && 'indeterminate'
                  }
                  onCheckedChange={(checked) => {
                    handleSelectShown(checked === true)
                  }}
                />
              </TableHead>
              <TableHead aria-sort={search.sort === 'seen' ? undefined : 'ascending'}>
                <button
                  type='button'
                  className='font-medium hover:underline'
                  onClick={() => {
                    updateSearch({ sort: undefined })
                  }}
                >
                  Name
                </button>
              </TableHead>
              <TableHead className='max-md:hidden'>Role</TableHead>
              <TableHead className='max-md:hidden'>Labels</TableHead>
              <TableHead className='max-md:hidden' aria-sort={search.sort === 'seen' ? 'ascending' : undefined}>
                <button
                  type='button'
                  className='font-medium hover:underline'
                  onClick={() => {
                    updateSearch({ sort: 'seen' })
                  }}
                >
                  Status
                </button>
              </TableHead>
              <TableHead className='w-12'>
                <span className='sr-only'>Changes</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!members &&
              !error &&
              Array.from({ length: 5 }, (_, index) => (
                <TableRow key={index}>
                  <TableCell colSpan={6}>
                    <Skeleton className='h-8' />
                  </TableCell>
                </TableRow>
              ))}
            {members && shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className='py-10 text-center text-muted-foreground'>
                  {isFiltered ? 'Nobody matches.' : 'Nobody is here yet.'}
                </TableCell>
              </TableRow>
            )}
            {shown.map((member) => (
              <PersonRow
                key={member.id}
                member={member}
                labelNames={member.label_ids
                  .map((id) => labelNamesById.get(id))
                  .filter(Boolean)
                  .join(', ')}
                isSelected={selectedIds.has(member.id)}
                canLabel={canLabel}
                onSelect={handleSelect}
                onLabels={setLabelsForId}
                onChangeRole={setRoleForId}
                onChanged={reload}
                onSlips={setSlips}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      {members && isFiltered && (
        <p className='text-sm text-muted-foreground'>
          Showing {shown.length.toLocaleString()} of {members.length.toLocaleString()}
        </p>
      )}

      {canInvite && <WaitingInvites invites={invites.invites} onChanged={invites.reload} />}

      {labelsFor && (
        <Dialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setLabelsForId(null)
          }}
        >
          <DialogContent className='sm:max-w-2xl'>
            <DialogHeader>
              <DialogTitle>Labels for {memberNameOf(labelsFor)}</DialogTitle>
              <DialogDescription>People labels add them to every room the label is on.</DialogDescription>
            </DialogHeader>
            <PersonLabels member={labelsFor} onChanged={reload} />
          </DialogContent>
        </Dialog>
      )}
      {roleFor && (
        <RoleDialog
          member={roleFor}
          onClose={() => {
            setRoleForId(null)
          }}
          onChanged={reload}
          onSlips={setSlips}
        />
      )}
      {dialog === 'bulk' && (
        <BulkChangeDialog
          people={selected.map((member) => ({ id: member.id, name: memberNameOf(member) }))}
          onClose={() => {
            setDialog(null)
          }}
          onDone={() => {
            setDialog(null)
            setSelectedIds(new Set())
            for (const delayMs of READ_AGAIN_AFTER_BULK_MS) setTimeout(reload, delayMs)
          }}
        />
      )}
      {dialog === 'invite' && (
        <InviteDialog
          onClose={() => {
            setDialog(null)
            // Some may have gone before others were refused
            invites.reload()
          }}
          onInvited={() => {
            setDialog(null)
            invites.reload()
          }}
        />
      )}
      {dialog === 'managed' && (
        <ManagedAccountDialog
          onClose={() => {
            setDialog(null)
          }}
          onCreated={(slip) => {
            setDialog(null)
            setSlips([slip])
            reload()
          }}
        />
      )}
      <SlipsDialog
        slips={slips}
        onClose={() => {
          setSlips([])
        }}
      />
    </ManagePage>
  )
}

export default PeoplePage
