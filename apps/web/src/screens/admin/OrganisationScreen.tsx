import { useState } from 'react'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Input, Textarea } from '../../components/inputs.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import useRequest from '../../components/useRequest.ts'
import formatTime from '../../data/formatTime.ts'
import { useNavigation } from '../NavigationContext.tsx'

type Report = {
  id: string
  workspace_id: string
  room_id: string
  message_id: string
  room_name: string
  workspace_name: string
  reporter_name: string | null
  reported_name: string | null
  reported_user_id: string
  reporter_user_id: string
  content: string
  note: string | null
  created_at: string
}

const NameAndHandle = () => {
  const { me, workspace } = useNavigation()
  const { reloadMe } = useSession()
  const organisation = me.organisations.find(($organisation) => $organisation.id === workspace.organisation_id)
  const { register, handleSubmit } = useForm<{ name: string; handle: string }>({
    values: { name: organisation?.name ?? '', handle: organisation?.handle ?? '' },
  })
  const { run, busy, error } = useAction()

  // Names and handles come from /me, so it loads again to show the new ones
  const handleSave = handleSubmit(({ name, handle }) =>
    run(async () => {
      await request(`/organisations/${workspace.organisation_id}`, { method: 'PATCH', body: { name, handle } })
      await reloadMe()
    }),
  )

  return (
    <Section title='Name and handle'>
      <form className='flex max-w-md flex-col gap-3' onSubmit={handleSave}>
        <Field label='Organisation name'>
          <Input required {...register('name')} />
        </Field>
        <Field
          label='Handle'
          hint='Managed accounts type it to sign in. Changing it means they type the new one from then on, so hand out new slips.'
        >
          <Input required {...register('handle')} />
        </Field>
        <ErrorText error={error} />
        <div>
          <Button type='submit' busy={busy}>
            Save name and handle
          </Button>
        </div>
      </form>
    </Section>
  )
}

const NewWorkspace = () => {
  const { workspace } = useNavigation()
  const { reloadMe } = useSession()
  const { register, handleSubmit, reset } = useForm<{ name: string }>()
  const { run, busy, error } = useAction()

  const handleCreate = handleSubmit(({ name }) =>
    run(async () => {
      await request(`/organisations/${workspace.organisation_id}/workspaces`, {
        method: 'POST',
        body: { name, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      })
      reset()
      await reloadMe()
    }),
  )

  return (
    <Section title='New workspace' description='Owners are admins of every workspace.'>
      <form className='flex items-end gap-3' onSubmit={handleCreate}>
        <Field label='Name'>
          <Input required {...register('name')} />
        </Field>
        <Button type='submit' variant='primary' busy={busy}>
          Make workspace
        </Button>
      </form>
      <ErrorText error={error} />
    </Section>
  )
}

const ArchiveRetention = () => {
  const { workspace } = useNavigation()
  const { register, handleSubmit } = useForm<{ days: string }>({ defaultValues: { days: '365' } })
  const [savedDays, setSavedDays] = useState<number | null>(null)
  const { run, busy, error } = useAction()

  const handleSave = handleSubmit(({ days }) =>
    run(async () => {
      const { organisation } = await request<{ organisation: { archiveRetentionDays: number } }>(
        `/organisations/${workspace.organisation_id}`,
        {
          method: 'PATCH',
          body: { archiveRetentionDays: Number(days) },
        },
      )
      setSavedDays(organisation.archiveRetentionDays)
    }),
  )

  return (
    <Section title='Archive' description='How long edited, deleted and expired messages are kept for admins to read.'>
      <form className='flex items-end gap-3' onSubmit={handleSave}>
        <Field label='Keep for (days)'>
          <Input type='number' min={30} max={3650} required {...register('days')} />
        </Field>
        <Button type='submit' busy={busy}>
          Save retention
        </Button>
        {savedDays !== null && <span className='text-zinc-600'>Kept for {savedDays} days.</span>}
      </form>
      <ErrorText error={error} />
    </Section>
  )
}

const BlockedWords = () => {
  const { workspace } = useNavigation()
  const { data } = useRequest<{ words: string[] }>(`/organisations/${workspace.organisation_id}/blocked-words`)
  const { register, handleSubmit } = useForm<{ words: string }>({ values: { words: data?.words.join('\n') ?? '' } })
  const { run, busy, error } = useAction()

  const handleSave = handleSubmit(({ words }) =>
    run(() =>
      request(`/organisations/${workspace.organisation_id}/blocked-words`, {
        method: 'PUT',
        body: {
          words: words
            .split('\n')
            .map((word) => word.trim())
            .filter(Boolean),
        },
      }),
    ),
  )

  return (
    <Section title='Blocked words' description='Starred out of every message in the organisation. One word per line.'>
      <form className='flex max-w-md flex-col gap-3' onSubmit={handleSave}>
        <Textarea rows={5} {...register('words')} />
        <ErrorText error={error} />
        <div>
          <Button type='submit' busy={busy}>
            Save blocked words
          </Button>
        </div>
      </form>
    </Section>
  )
}

const Reports = () => {
  const { workspace, go } = useNavigation()
  const { data, error, reload } = useRequest<{ reports: Report[] }>(
    `/organisations/${workspace.organisation_id}/reports`,
  )

  return (
    <Section
      title='Reported messages'
      description='What each message said when it was reported.'
      actions={<Button onClick={reload}>Reload</Button>}
    >
      <ErrorText error={error} />
      {data?.reports.length === 0 && <p className='text-zinc-600'>Nothing reported.</p>}
      {data?.reports.map((report) => (
        <article key={report.id} className='border-b border-zinc-200 pb-2'>
          <p className='text-xs text-zinc-600'>
            {report.reporter_name ?? 'Someone'} reported {report.reported_name ?? 'someone'} in {report.room_name}
            {report.workspace_id !== workspace.id && ` (${report.workspace_name})`}, {formatTime(report.created_at)}
          </p>
          <p className='whitespace-pre-wrap'>{report.content}</p>
          {report.note && <p className='text-zinc-600'>Note: {report.note}</p>}
          <button
            className='text-accent-700 hover:underline'
            type='button'
            onClick={() => {
              go({
                kind: 'room',
                roomId: report.room_id,
                workspaceId: report.workspace_id,
                messageId: report.message_id,
              })
            }}
          >
            Open message
          </button>
        </article>
      ))}
    </Section>
  )
}

const OrganisationScreen = () => {
  const { me, workspace } = useNavigation()
  const organisation = me.organisations.find(($organisation) => $organisation.id === workspace.organisation_id)

  return (
    <>
      <ScreenHeader
        title='Manage organisation'
        description={organisation ? `${organisation.name}, handle ${organisation.handle}` : undefined}
      />
      <div className='flex-1 overflow-y-auto px-6'>
        <NameAndHandle />
        <NewWorkspace />
        <ArchiveRetention />
        <BlockedWords />
        <Reports />
      </div>
    </>
  )
}

export default OrganisationScreen
