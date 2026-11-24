import useAdminWorkspace from '@jalwa/hooks/useAdminWorkspace'
import useSupportInbox from '@jalwa/hooks/useSupportInbox'
import can from '@jalwa/shared/permissions/can'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import { useNavigation } from '../NavigationContext.tsx'

const SupportInbox = () => {
  const { me, workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { data: conversations } = useSupportInbox({ userId: me.user.id, workspaceId: workspace.id })

  return (
    <Section
      title='Support inbox'
      description='Members who messaged the admins. Waiting means nobody has answered yet.'
    >
      {conversations.length === 0 && <p className='text-zinc-600'>Nobody has messaged the admins.</p>}
      {conversations.map((conversation) => (
        <div key={conversation.room_id} className='flex items-center gap-3'>
          <span className='flex-1'>
            {nameOf(conversation.user_id)}
            <span className='text-xs text-zinc-600'>
              {conversation.waiting ? ', waiting' : ''}
              {conversation.unread > 0 && `, ${conversation.unread} unread`}
              {conversation.last_message_at && `, last message ${formatTime(conversation.last_message_at)}`}
            </span>
          </span>
          <Button
            variant='ghost'
            onClick={() => {
              go({ kind: 'room', roomId: conversation.room_id })
            }}
          >
            Open conversation
          </Button>
        </div>
      ))}
    </Section>
  )
}

const WorkspaceName = () => {
  const { workspace } = useNavigation()
  const { reloadMe } = useSession()
  const { register, handleSubmit } = useForm<{ name: string }>({ values: { name: workspace.name } })
  const { run, busy, error } = useAction()

  // Names come from /me, so it loads again to show the new one
  const handleSave = handleSubmit(({ name }) =>
    run(async () => {
      await request(`/workspaces/${workspace.id}`, { method: 'PATCH', body: { name } })
      await reloadMe()
    }),
  )

  return (
    <Section title='Name' description='Everyone sees the new name the next time their app loads.'>
      <form className='flex items-end gap-3' onSubmit={handleSave}>
        <Field label='Workspace name'>
          <Input required {...register('name')} />
        </Field>
        <Button type='submit' busy={busy}>
          Save name
        </Button>
      </form>
      <ErrorText error={error} />
    </Section>
  )
}

const QuietHours = () => {
  const { workspace } = useNavigation()
  const { register, handleSubmit } = useForm<{ start: string; end: string }>()
  const { run, busy, error } = useAction()

  const handleSave = handleSubmit(({ start, end }) =>
    run(() =>
      request(`/workspaces/${workspace.id}/quiet-hours`, {
        method: 'PUT',
        body: { start: start || null, end: end || null },
      }),
    ),
  )

  return (
    <Section
      title='Quiet hours'
      description='No pushes between these times, in each person’s own time zone, except @important. Leave both empty to turn them off.'
    >
      <form className='flex items-end gap-3' onSubmit={handleSave}>
        <Field label='From'>
          <Input type='time' {...register('start')} />
        </Field>
        <Field label='Until'>
          <Input type='time' {...register('end')} />
        </Field>
        <Button type='submit' busy={busy}>
          Save quiet hours
        </Button>
      </form>
      <ErrorText error={error} />
    </Section>
  )
}

const AdminDevices = () => {
  const { me, workspace } = useNavigation()
  const { holdsAll } = useAdminWorkspace({ userId: me.user.id, workspaceId: workspace.id })
  const { run, busy, error } = useAction()

  return (
    <Section
      title='What admins’ devices hold'
      description='Off, admins hold the rooms they joined and a preview of the rest, and a room comes onto their device when they open it.'
    >
      <Checkbox
        label='Admins’ devices hold every room'
        checked={holdsAll}
        disabled={busy}
        onChange={(event) =>
          void run(() =>
            request(`/workspaces/${workspace.id}/admin-devices`, {
              method: 'PUT',
              body: { holdAll: event.target.checked },
            }),
          )
        }
      />
      <ErrorText error={error} />
    </Section>
  )
}

const WorkspaceTab = () => {
  const { actor, workspace } = useNavigation()

  return (
    <>
      {can(actor, 'workspace.manage', { type: 'organisation', organisationId: workspace.organisation_id }) && (
        <WorkspaceName />
      )}
      <SupportInbox />
      {can(actor, 'workspace.edit', {
        type: 'workspace',
        organisationId: workspace.organisation_id,
        workspaceId: workspace.id,
      }) && <QuietHours />}
      {can(actor, 'organisation.edit', { type: 'organisation', organisationId: workspace.organisation_id }) && (
        <AdminDevices />
      )}
    </>
  )
}

export default WorkspaceTab
