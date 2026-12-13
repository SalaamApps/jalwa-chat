import usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { useNavigate } from '@tanstack/react-router'
import { useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Field from '../components/Field.tsx'
import { Input } from '../components/inputs.tsx'
import Section from '../components/Section.tsx'
import useAction from '../components/useAction.ts'
import formatTime from '../data/formatTime.ts'
import SignOutDialog from '../shell/SignOutDialog.tsx'
import useSignOut from '../shell/useSignOut.ts'
import ProfileForm from './personal/ProfileForm.tsx'

type OrganisationForm = { name: string; handle: string; workspaceName: string }

const Invites = () => {
  const { reloadMe } = useSession()
  const navigate = useNavigate()
  const { invites } = usePendingInvites()
  const { run, busy, error } = useAction()

  const handleAccept = (inviteId: string) =>
    run(async () => {
      const { workspaceId } = await request<{ workspaceId: string }>(`/invites/${inviteId}/accept`, { method: 'POST' })
      await reloadMe()
      await navigate({ to: '/w/$workspaceId', params: { workspaceId } })
    })

  return (
    <Section title='Invites' description='Workspaces that invited your email address.'>
      {invites.length === 0 && <p className='text-zinc-600'>No invites waiting.</p>}
      {invites.map((invite) => (
        <div key={invite.id} className='flex items-center justify-between gap-4 rounded-lg border border-zinc-200 p-3'>
          <div>
            <p className='font-medium'>
              {invite.workspace_name} in {invite.organisation_name}
            </p>
            <p className='text-xs text-zinc-600'>
              As {invite.role}. Ends {formatTime(invite.expires_at)}.
            </p>
          </div>
          <Button variant='primary' busy={busy} onClick={() => void handleAccept(invite.id)}>
            Join workspace
          </Button>
        </div>
      ))}
      <ErrorText error={error} />
    </Section>
  )
}

const CreateOrganisation = () => {
  const { reloadMe } = useSession()
  const navigate = useNavigate()
  const { register, handleSubmit, reset } = useForm<OrganisationForm>()
  const { run, busy, error } = useAction()

  const handleCreate = handleSubmit(({ name, handle, workspaceName }) =>
    run(async () => {
      const { workspace } = await request<{ workspace: { id: string } }>('/organisations', {
        method: 'POST',
        body: {
          name,
          handle,
          workspace: { name: workspaceName, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        },
      })
      reset()
      await reloadMe()
      await navigate({ to: '/w/$workspaceId', params: { workspaceId: workspace.id } })
    }),
  )

  return (
    <Section title='Create an organisation' description='You become its owner, with one workspace to start.'>
      <form className='flex max-w-sm flex-col gap-3' onSubmit={handleCreate}>
        <Field label='Organisation name'>
          <Input required {...register('name')} />
        </Field>
        <Field label='Handle' hint='Lowercase letters, numbers and dashes. Managed accounts sign in with it.'>
          <Input required {...register('handle')} />
        </Field>
        <Field label='First workspace'>
          <Input required {...register('workspaceName')} />
        </Field>
        <ErrorText error={error} />
        <div>
          <Button type='submit' variant='primary' busy={busy}>
            Create organisation
          </Button>
        </div>
      </form>
    </Section>
  )
}

const StartScreen = () => {
  const { me } = useSession()
  const signOut = useSignOut()

  return (
    <div className='overflow-y-auto px-6 py-4'>
      <div className='flex items-center justify-between gap-4'>
        <h1 className='text-lg font-semibold'>Welcome{me?.user.name ? `, ${me.user.name}` : ''}</h1>
        <Button variant='ghost' onClick={() => void signOut.requestSignOut()}>
          Sign out
        </Button>
        <SignOutDialog {...signOut} />
      </div>
      <p className='text-zinc-600'>Join a workspace you were invited to, or start your own.</p>
      {!me?.user.name && (
        <Section title='Your name' description='People see it beside your messages.'>
          <ProfileForm />
        </Section>
      )}
      <Invites />
      <CreateOrganisation />
    </div>
  )
}

export default StartScreen
