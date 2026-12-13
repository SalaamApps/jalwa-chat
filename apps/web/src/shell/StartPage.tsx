import { formatWhen } from '@jalwa/client/dateTime'
import usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { Link, useNavigate } from '@tanstack/react-router'
import { type SyntheticEvent, useState } from 'react'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import messageOf from '../components/messageOf.ts'
import { Button } from '../components/ui/button.tsx'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import SignOutDialog from './SignOutDialog.tsx'
import useSignOut from './useSignOut.ts'

const ROLE_WORDS = { [WorkspaceRole.admin]: 'an admin', [WorkspaceRole.member]: 'a member' } satisfies Record<
  WorkspaceRole,
  string
>

// A handle from the organisation's name, such as "st-marys" from "St Mary's", until one is typed
const handleOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, 40)

// The person's name, asked once, before anyone sees them in a room
const NameForm = () => {
  const { reloadMe } = useSession()
  const [name, setName] = useState('')
  const [isSaving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (event: SyntheticEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await request('/me/profile', { method: 'PUT', body: { name: name.trim(), preferredName: null, title: null } })
      await reloadMe()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className='flex flex-col gap-3' onSubmit={(event) => void handleSave(event)}>
      <Field>
        <FieldLabel htmlFor='start-name'>Your name</FieldLabel>
        <div className='flex gap-2'>
          <Input
            id='start-name'
            required
            autoComplete='name'
            value={name}
            onChange={(event) => {
              setName(event.target.value)
            }}
          />
          <Button type='submit' variant='outline' disabled={!name.trim() || isSaving}>
            Save
          </Button>
        </div>
        <FieldDescription>People see it beside your messages.</FieldDescription>
      </Field>
      {error && <FieldError>{error}</FieldError>}
    </form>
  )
}

const OrganisationForm = () => {
  const { reloadMe } = useSession()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [handle, setHandle] = useState<string | null>(null)
  const [workspaceName, setWorkspaceName] = useState('')
  const [isCreating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shownHandle = handle ?? handleOf(name)

  const handleCreate = async (event: SyntheticEvent) => {
    event.preventDefault()
    setCreating(true)
    try {
      const { workspace } = await request<{ workspace: { id: string } }>('/organisations', {
        method: 'POST',
        body: {
          name: name.trim(),
          handle: shownHandle,
          workspace: { name: workspaceName.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        },
      })
      await reloadMe()
      await navigate({ to: '/w/$workspaceId', params: { workspaceId: workspace.id } })
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setCreating(false)
    }
  }

  return (
    <form className='flex flex-col gap-4' onSubmit={(event) => void handleCreate(event)}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='organisation-name'>Organisation name</FieldLabel>
          <Input
            id='organisation-name'
            required
            placeholder='Such as St Mary’s School'
            value={name}
            onChange={(event) => {
              setName(event.target.value)
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='organisation-handle'>Handle</FieldLabel>
          <Input
            id='organisation-handle'
            required
            pattern='[a-z0-9-]+'
            value={shownHandle}
            onChange={(event) => {
              setHandle(event.target.value)
            }}
          />
          <FieldDescription>
            Lowercase letters, numbers and dashes. Accounts your organisation makes sign in with it.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor='first-workspace'>First workspace</FieldLabel>
          <Input
            id='first-workspace'
            required
            placeholder='Such as Staff'
            value={workspaceName}
            onChange={(event) => {
              setWorkspaceName(event.target.value)
            }}
          />
        </Field>
      </FieldGroup>
      {error && <FieldError>{error}</FieldError>}
      <div>
        <Button type='submit' disabled={isCreating}>
          Create organisation
        </Button>
      </div>
    </form>
  )
}

/**
 * For someone in no workspace yet, and where invite links land: the person's name if they have none, the invites
 * waiting for their address, and an organisation of their own, of which they become the owner.
 */
const StartPage = () => {
  const { me, reloadMe } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const { invites, isLoading } = usePendingInvites()
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)
  const now = new Date()
  const firstWorkspace = me?.workspaces[0]

  const handleJoin = async (inviteId: string) => {
    setJoiningId(inviteId)
    setJoinError(null)
    try {
      const { workspaceId } = await request<{ workspaceId: string }>(`/invites/${inviteId}/accept`, { method: 'POST' })
      await reloadMe()
      await navigate({ to: '/w/$workspaceId', params: { workspaceId } })
    } catch (caught) {
      setJoinError(messageOf(caught))
    } finally {
      setJoiningId(null)
    }
  }

  return (
    <main className='flex min-h-dvh flex-col items-center bg-muted/40 px-4 py-10'>
      <div className='flex w-full max-w-lg flex-col gap-6'>
        <header className='flex items-center gap-3'>
          <p className='flex-1 text-lg font-semibold'>Jalwa</p>
          {firstWorkspace && (
            <Button variant='ghost' size='sm' asChild>
              <Link to='/w/$workspaceId' params={{ workspaceId: firstWorkspace.id }}>
                Back to {firstWorkspace.name}
              </Link>
            </Button>
          )}
          <Button variant='ghost' size='sm' onClick={() => void signOut.requestSignOut()}>
            Sign out
          </Button>
          <SignOutDialog {...signOut} />
        </header>

        <div className='flex flex-col gap-1'>
          <h1 className='text-2xl font-semibold'>Welcome{me?.user.name ? `, ${me.user.name}` : ''}</h1>
          <p className='text-sm text-muted-foreground'>
            Join a workspace you were invited to, or start one for your school.
          </p>
        </div>

        {me && !me.user.name && (
          <section className='rounded-xl border bg-background p-5 shadow-sm'>
            <NameForm />
          </section>
        )}

        <section className='flex flex-col gap-3 rounded-xl border bg-background p-5 shadow-sm'>
          <div className='flex flex-col gap-1'>
            <h2 className='font-semibold'>Invites</h2>
            <p className='text-sm text-muted-foreground'>
              {me?.user.email ? `Workspaces that invited ${me.user.email}.` : 'Workspaces that invited you.'}
            </p>
          </div>
          {!isLoading && invites.length === 0 && (
            <p className='text-sm text-muted-foreground'>
              No invites waiting. Ask your school’s admin to invite this address.
            </p>
          )}
          {invites.length > 0 && (
            <ul className='flex flex-col divide-y rounded-lg border'>
              {invites.map((invite) => (
                <li key={invite.id} className='flex items-center gap-3 px-3 py-2.5'>
                  <div className='flex min-w-0 flex-1 flex-col'>
                    <span className='truncate text-sm font-medium'>
                      {invite.workspace_name} in {invite.organisation_name}
                    </span>
                    <span className='truncate text-xs text-muted-foreground'>
                      As {ROLE_WORDS[invite.role]}. Ends {formatWhen(new Date(invite.expires_at), now)}.
                    </span>
                  </div>
                  <Button size='sm' disabled={joiningId !== null} onClick={() => void handleJoin(invite.id)}>
                    Join workspace
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {joinError && <FieldError>{joinError}</FieldError>}
        </section>

        <section className='flex flex-col gap-4 rounded-xl border bg-background p-5 shadow-sm'>
          <div className='flex flex-col gap-1'>
            <h2 className='font-semibold'>Start an organisation</h2>
            <p className='text-sm text-muted-foreground'>You become its owner, with one workspace to begin.</p>
          </div>
          <OrganisationForm />
        </section>
      </div>
    </main>
  )
}

export default StartPage
