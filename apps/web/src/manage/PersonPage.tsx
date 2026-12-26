import {
  healthWordsOf,
  isOwner,
  isSuspended,
  mainAccountsOf,
  memberNameOf,
  roleWordsOf,
  type WorkspaceMember,
} from '@jalwa/client/workspaceMembers'
import can from '@jalwa/shared/permissions/can'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '../components/ui/empty.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import formatTime from '../data/formatTime.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import ManagePage from './ManagePage.tsx'
import messageOf from '../components/messageOf.ts'
import PersonLabels from './PersonLabels.tsx'
import PersonStatus from './PersonStatus.tsx'
import AddEmailDialog from './AddEmailDialog.tsx'
import RenameDialog from './RenameDialog.tsx'
import SlipsDialog, { type NamedSlip } from './SlipsDialog.tsx'
import RoleDialog from './RoleDialog.tsx'
import usePersonActions from './usePersonActions.ts'
import useWorkspaceMembers from './useWorkspaceMembers.ts'

const NOBODY = 'nobody'

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className='flex flex-col gap-0.5'>
    <dt className='text-sm text-muted-foreground'>{label}</dt>
    <dd>{children}</dd>
  </div>
)

type PersonProps = {
  member: WorkspaceMember
  members: WorkspaceMember[]
  reload: () => void
}

const Person = ({ member, members, reload }: PersonProps) => {
  const { actor, workspace, me } = useWorkspace()
  const navigate = useNavigate()
  const [isRenaming, setIsRenaming] = useState(false)
  const [isAddingEmail, setIsAddingEmail] = useState(false)
  const [slips, setSlips] = useState<NamedSlip[]>([])
  const [isChangingRole, setIsChangingRole] = useState(false)
  const actions = usePersonActions(member, {
    onChanged: reload,
    onSlips: setSlips,
    onChangeRole: () => {
      setIsChangingRole(true)
    },
    onRemoved: () => {
      void navigate({ to: '/w/$workspaceId/manage/people', params: { workspaceId: workspace.id } })
    },
  })
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId: workspace.id } as const
  const name = member.preferred_name ?? member.name ?? 'them'
  const health = healthWordsOf(member)
  const canManageAccounts = can(actor, 'member.manage_accounts', target)
  const canManageAccount = member.managed && canManageAccounts
  // Keep in step with updateMemberProfile on the backend, which also leaves people in another organisation to themselves
  const canRename =
    canManageAccounts &&
    (!isOwner(member) ||
      can(actor, 'organisation.manage_owners', { type: 'organisation', organisationId: workspace.organisation_id }))
  const lookingAfter = members.find(({ id }) => id === member.linked_to_user_id)
  // An account given an email keeps its link, so whoever runs the workspace can still change it
  const canChangeLink = (member.managed || member.linked_to_user_id !== null) && can(actor, 'member.link', target)

  // The organisation's other workspaces the admin runs, split by whether the person is in them
  const otherWorkspaces = me.workspaces.filter(
    ({ id, organisation_id: organisationId }) =>
      id !== workspace.id &&
      organisationId === workspace.organisation_id &&
      can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: id }),
  )
  const alsoIn = otherWorkspaces.filter(({ id }) => member.workspace_ids.includes(id))
  const canBeAddedTo = isSuspended(member) ? [] : otherWorkspaces.filter(({ id }) => !member.workspace_ids.includes(id))

  const change = async (what: string, run: () => Promise<unknown>) => {
    try {
      await run()
      return true
    } catch (error) {
      toast.error(`Couldn’t ${what}`, { description: messageOf(error) })
      return false
    } finally {
      reload()
    }
  }

  // The backend links an account to one person at a time, so a new one unlinks the old first
  const handleLookedAfterBy = async (mainUserId: string) => {
    const linksPath = `/workspaces/${workspace.id}/links`
    if (member.linked_to_user_id) {
      const isUnlinked = await change('unlink the accounts', () =>
        request(`${linksPath}/${member.id}`, { method: 'DELETE' }),
      )
      if (!isUnlinked) return
    }
    if (mainUserId === NOBODY) return
    await change('link the accounts', () =>
      request(linksPath, { method: 'POST', body: { linkedUserId: member.id, mainUserId } }),
    )
  }

  const handleAddToWorkspace = async (workspaceId: string) => {
    const added = canBeAddedTo.find(({ id }) => id === workspaceId)
    if (!added) return
    const isAdded = await change(`add them to ${added.name}`, () =>
      request(`/workspaces/${added.id}/managed-accounts/${member.id}`, {
        method: 'PUT',
        body: { fromWorkspaceId: workspace.id },
      }),
    )
    if (isAdded) toast.success(`${name} is in ${added.name} now`, { description: 'Switch to it to add them to rooms.' })
  }

  const safeActions = actions.filter((action) => !action.isDestructive)
  const destructiveActions = actions.filter((action) => action.isDestructive)

  return (
    <ManagePage
      title={memberNameOf(member)}
      leading={<InitialsAvatar name={memberNameOf(member)} className='size-14 text-lg' />}
      breadcrumb={
        <nav aria-label='Breadcrumb' className='text-sm text-muted-foreground'>
          <Link
            to='/w/$workspaceId/manage/people'
            params={{ workspaceId: workspace.id }}
            className='text-primary underline underline-offset-2'
          >
            People
          </Link>{' '}
          / {memberNameOf(member)}
        </nav>
      }
      description={[
        roleWordsOf(member),
        member.title,
        member.name && (member.email ?? (member.username && `@${member.username}`)),
      ]
        .filter(Boolean)
        .join(' · ')}
      actions={safeActions.map((action) => (
        <Button key={action.key} variant='outline' onClick={() => void action.run()}>
          {action.label}
        </Button>
      ))}
    >
      <div className='flex flex-wrap items-start gap-6'>
        <div className='flex min-w-0 flex-[999_1_420px] flex-col gap-8'>
          <section className='flex flex-col gap-3'>
            <h2 className='font-semibold'>Status</h2>
            <PersonStatus
              workspaceId={workspace.id}
              userId={member.id}
              hasEmail={member.email !== null || Boolean(member.has_digest_email)}
            />
          </section>

          {can(actor, 'label.manage', target) && (
            <section className='flex flex-col gap-3'>
              <h2 className='font-semibold'>Labels</h2>
              <p className='text-sm text-muted-foreground'>People labels add them to every room the label is on.</p>
              <PersonLabels member={member} onChanged={reload} />
            </section>
          )}

          {canRename && (
            <section className='flex flex-col gap-3'>
              <h2 className='font-semibold'>Name and title</h2>
              <p className='text-sm text-muted-foreground'>
                {[member.name, member.preferred_name && `goes by ${member.preferred_name}`, member.title]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div>
                <Button
                  variant='outline'
                  onClick={() => {
                    setIsRenaming(true)
                  }}
                >
                  Change name and title
                </Button>
              </div>
            </section>
          )}

          {canManageAccount && (
            <section className='flex flex-col gap-3'>
              <h2 className='font-semibold'>Managed account</h2>
              <p className='text-sm text-muted-foreground'>
                Signs in as {member.username ?? 'their username'}, with the password on their slip.
              </p>
              <div>
                <Button
                  variant='outline'
                  onClick={() => {
                    setIsAddingEmail(true)
                  }}
                >
                  Add an email address
                </Button>
              </div>
            </section>
          )}
        </div>

        <aside className='flex flex-[1_1_260px] flex-col gap-4 rounded-lg border p-4'>
          <dl className='flex flex-col gap-4'>
            <Fact label='Status'>
              <span className={health ? 'text-destructive' : undefined}>{health ?? 'Gets messages'}</span>
              {member.health.lastSeenAt && (
                <span className='block text-sm text-muted-foreground'>Seen {formatTime(member.health.lastSeenAt)}</span>
              )}
            </Fact>
            {member.expires_at && <Fact label='Guest until'>{formatTime(member.expires_at)}</Fact>}
            {canChangeLink && (
              <Fact label='Looked after by'>
                <Select
                  value={member.linked_to_user_id ?? NOBODY}
                  onValueChange={(value) => void handleLookedAfterBy(value)}
                >
                  <SelectTrigger aria-label='Looked after by' className='mt-1 w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>Nobody</SelectItem>
                    {mainAccountsOf(members, member).map((each) => (
                      <SelectItem key={each.id} value={each.id}>
                        {each.name ?? 'Someone'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Fact>
            )}
            {!canChangeLink && lookingAfter && <Fact label='Looked after by'>{lookingAfter.name}</Fact>}
            {canManageAccount && otherWorkspaces.length > 0 && (
              <Fact label='Also in'>
                {alsoIn.length > 0 ? alsoIn.map(({ name: $name }) => $name).join(', ') : 'No other workspace'}
                {canBeAddedTo.length > 0 && (
                  <Select value='' onValueChange={(value) => void handleAddToWorkspace(value)}>
                    <SelectTrigger aria-label='Add to another workspace' className='mt-2 w-full'>
                      <SelectValue placeholder='Add to another workspace' />
                    </SelectTrigger>
                    <SelectContent>
                      {canBeAddedTo.map((each) => (
                        <SelectItem key={each.id} value={each.id}>
                          {each.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Fact>
            )}
          </dl>
          {destructiveActions.length > 0 && (
            <div className='flex flex-col gap-2 border-t pt-4'>
              {destructiveActions.map((action) => (
                <Button
                  key={action.key}
                  variant='outline'
                  className='text-destructive'
                  onClick={() => void action.run()}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          )}
        </aside>
      </div>

      {isRenaming && (
        <RenameDialog
          member={member}
          onClose={() => {
            setIsRenaming(false)
          }}
          onRenamed={() => {
            setIsRenaming(false)
            reload()
          }}
        />
      )}
      {isChangingRole && (
        <RoleDialog
          member={member}
          onClose={() => {
            setIsChangingRole(false)
          }}
          onChanged={reload}
          onSlips={setSlips}
        />
      )}
      {isAddingEmail && (
        <AddEmailDialog
          member={member}
          onClose={() => {
            setIsAddingEmail(false)
          }}
          onAdded={() => {
            setIsAddingEmail(false)
            toast.success(`${name} signs in with their email now`)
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

/**
 * A person in the workspace, on a page of their own, for when everything about them needs changing: their labels, a
 * managed account's name, who looks after it and its other workspaces, and their role, suspension and removal.
 */
const PersonPage = () => {
  const { userId } = useParams({ from: '/_app/w/$workspaceId/manage/people/$userId' })
  const { workspace } = useWorkspace()
  const { members, error, reload } = useWorkspaceMembers(workspace.id)
  const member = members?.find(({ id }) => id === userId)

  if (error) return <p className='p-8 text-destructive'>{error}</p>
  if (!members) {
    return (
      <div className='flex flex-col gap-4 p-8'>
        <Skeleton className='h-8 w-64' />
        <Skeleton className='h-40' />
      </div>
    )
  }
  if (!member) {
    return (
      <Empty className='flex-1'>
        <EmptyHeader>
          <EmptyTitle>They’re not in {workspace.name}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant='outline'>
            <Link to='/w/$workspaceId/manage/people' params={{ workspaceId: workspace.id }}>
              Back to people
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  return <Person member={member} members={members} reload={reload} />
}

export default PersonPage
