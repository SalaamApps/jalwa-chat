import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import { usePowerSync, useQuery } from '@powersync/react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import { useSession } from '../../auth/SessionContext.tsx'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select } from '../../components/inputs.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import upsert from '../../data/upsert.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'
import ProfileForm from './ProfileForm.tsx'

type PreferenceRow = {
  default_notification_level: NotificationLevel | null
  digest: DigestFrequency | null
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  language: string | null
  quick_reactions: string | null
  grouping_group_ids: string | null
  chip_label_ids: string | null
}

type PreferenceForm = {
  defaultNotificationLevel: NotificationLevel
  digest: DigestFrequency
  quietHoursStart: string
  quietHoursEnd: string
  language: string
  quickReactions: string
  groupingGroupId: string
}

const DEVICE_ID_KEY = 'jalwa.device'

const Preferences = () => {
  const db = usePowerSync()
  const { me, workspace } = useNavigation()
  const { data } = useQuery<PreferenceRow>('SELECT * FROM user_preference')
  const { data: groups } = useQuery<{ id: string; name: string }>(
    'SELECT id, name FROM label_group WHERE applies_to = ? AND archived_at IS NULL AND (workspace_id IS NULL OR workspace_id = ?) ORDER BY position',
    [LabelAppliesTo.rooms, workspace.id],
  )
  const preference = data[0]
  const { register, handleSubmit, formState } = useForm<PreferenceForm>({
    values: {
      defaultNotificationLevel: preference?.default_notification_level ?? NotificationLevel.all,
      digest: preference?.digest ?? DigestFrequency.off,
      quietHoursStart: preference?.quiet_hours_start ?? '',
      quietHoursEnd: preference?.quiet_hours_end ?? '',
      language: preference?.language ?? '',
      quickReactions: parseJsonColumn<string[]>(preference?.quick_reactions ?? null, []).join(' '),
      groupingGroupId: parseJsonColumn<string[]>(preference?.grouping_group_ids ?? null, [])[0] ?? '',
    },
  })

  const handleSave = handleSubmit((values) => {
    const quickReactions = values.quickReactions.split(/\s+/).filter(Boolean)
    return db.writeTransaction((tx) =>
      upsert(tx, 'user_preference', makeKeyedId('user_preference', me.user.id), {
        user_id: me.user.id,
        default_notification_level: values.defaultNotificationLevel,
        digest: values.digest,
        quiet_hours_start: values.quietHoursStart || null,
        quiet_hours_end: values.quietHoursEnd || null,
        language: values.language || null,
        quick_reactions: quickReactions.length > 0 ? JSON.stringify(quickReactions) : null,
        grouping_group_ids: values.groupingGroupId ? JSON.stringify([values.groupingGroupId]) : null,
        updated_at: new Date().toISOString(),
      }),
    )
  })

  return (
    <Section title='Preferences' description='They sync to your other devices.'>
      <form className='flex max-w-md flex-col gap-3' onSubmit={handleSave}>
        <Field label='Notify me about'>
          <Select {...register('defaultNotificationLevel')}>
            <option value={NotificationLevel.all}>Every message</option>
            <option value={NotificationLevel.mentions}>Mentions only</option>
            <option value={NotificationLevel.none}>Nothing</option>
          </Select>
        </Field>
        <Field label='Email digest of unread messages'>
          <Select {...register('digest')}>
            <option value={DigestFrequency.off}>Off</option>
            <option value={DigestFrequency.daily}>Daily</option>
          </Select>
        </Field>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Quiet hours from'>
            <Input type='time' {...register('quietHoursStart')} />
          </Field>
          <Field label='Until'>
            <Input type='time' {...register('quietHoursEnd')} />
          </Field>
        </div>
        <Field label='Language' hint='A language tag, such as en-GB.'>
          <Input {...register('language')} />
        </Field>
        <Field label='Quick reactions' hint='Emoji separated by spaces. Empty uses the defaults.'>
          <Input {...register('quickReactions')} />
        </Field>
        <Field label='Group your rooms by'>
          <Select {...register('groupingGroupId')}>
            <option value=''>The workspace’s default</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>
        <div>
          <Button type='submit' variant='primary' busy={formState.isSubmitting}>
            Save preferences
          </Button>
        </div>
      </form>
    </Section>
  )
}

const ChangeEmail = () => {
  const { me, reloadMe } = useSession()
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const { register, handleSubmit, reset } = useForm<{ email: string; code: string }>()
  const { run, busy, error } = useAction()

  const handleSendCode = handleSubmit(({ email }) =>
    run(async () => {
      await request('/me/email/code', { method: 'POST', body: { email } })
      setCodeSentTo(email)
    }),
  )

  const handleChange = handleSubmit(({ email, code }) =>
    run(async () => {
      await request('/me/email', { method: 'PUT', body: { email, code } })
      setCodeSentTo(null)
      reset()
      await reloadMe()
    }),
  )

  return (
    <Section title='Email' description={`You sign in with ${me?.user.email ?? 'no email'}.`}>
      <form className='flex max-w-md flex-col gap-3' onSubmit={codeSentTo ? handleChange : handleSendCode}>
        <Field label='New email'>
          <Input type='email' required disabled={Boolean(codeSentTo)} {...register('email')} />
        </Field>
        {codeSentTo && (
          <Field label='Code' hint={`We sent it to ${codeSentTo}.`}>
            <Input required autoFocus {...register('code')} />
          </Field>
        )}
        <ErrorText error={error} />
        <div>
          <Button type='submit' variant='primary' busy={busy}>
            {codeSentTo ? 'Change email' : 'Email me a code'}
          </Button>
        </div>
      </form>
    </Section>
  )
}

// Registers this browser as an app install, so member health shows it. It cannot get pushes.
const TestDevice = () => {
  const { run, busy, error } = useAction()
  const [registeredAt, setRegisteredAt] = useState<string | null>(null)

  const handleRegister = () =>
    run(async () => {
      const deviceId = localStorage.getItem(DEVICE_ID_KEY) ?? crypto.randomUUID()
      localStorage.setItem(DEVICE_ID_KEY, deviceId)
      await request(`/devices/${deviceId}`, {
        method: 'PUT',
        body: {
          installId: deviceId,
          platform: 'ios',
          appVersion: 'web-test',
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          notificationsAllowed: false,
          pushToken: null,
          firstSyncMs: Math.round(performance.now()),
          databaseBytes: null,
        },
      })
      setRegisteredAt(new Date().toISOString())
    })

  return (
    <Section
      title='This browser as a device'
      description='Sends the heartbeat an app install sends, with no push token.'
    >
      <div className='flex items-center gap-3'>
        <Button busy={busy} onClick={() => void handleRegister()}>
          Send heartbeat
        </Button>
        {registeredAt && <span className='text-zinc-600'>Sent {formatTime(registeredAt)}.</span>}
      </div>
      <ErrorText error={error} />
    </Section>
  )
}

const HiddenPeople = () => {
  const db = usePowerSync()
  const { workspace } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)
  const { data: hidden } = useQuery<{ id: string; hidden_user_id: string }>(
    'SELECT id, hidden_user_id FROM hidden_person',
  )

  return (
    <Section title='Hidden people' description='Their messages are folded away and do not notify you.'>
      {hidden.length === 0 && <p className='text-zinc-600'>You have not hidden anyone.</p>}
      {hidden.map((row) => (
        <div key={row.id} className='flex items-center gap-3'>
          <span className='flex-1'>{nameOf(row.hidden_user_id)}</span>
          <Button variant='ghost' onClick={() => void db.execute('DELETE FROM hidden_person WHERE id = ?', [row.id])}>
            Show again
          </Button>
        </div>
      ))}
    </Section>
  )
}

const RefusedWrites = () => {
  const db = usePowerSync()
  const { data: rejections } = useQuery<{
    id: string
    table_name: string
    operation: string
    reason: string
    content: string | null
    created_at: string
  }>('SELECT * FROM write_rejection ORDER BY created_at DESC')

  return (
    <Section title='Refused writes' description='Changes this account made that the backend refused, with why.'>
      {rejections.length === 0 && <p className='text-zinc-600'>None. Everything went through.</p>}
      {rejections.map((rejection) => (
        <div key={rejection.id} className='flex items-start gap-3'>
          <div className='min-w-0 flex-1'>
            <p>
              {rejection.operation} {rejection.table_name}: {rejection.reason}
            </p>
            <p className='truncate text-xs text-zinc-600'>
              {formatTime(rejection.created_at)} {rejection.content}
            </p>
          </div>
          <Button
            variant='ghost'
            onClick={() => void db.execute('DELETE FROM write_rejection WHERE id = ?', [rejection.id])}
          >
            Dismiss
          </Button>
        </div>
      ))}
    </Section>
  )
}

const Account = () => {
  const { signOut } = useSession()
  const [confirmed, setConfirmed] = useState(false)
  const { run, busy, error } = useAction()
  const [signedOutOthers, setSignedOutOthers] = useState(false)

  const handleSignOutOthers = () =>
    run(async () => {
      await request('/auth/sign-out-others', { method: 'POST' })
      setSignedOutOthers(true)
    })

  const handleDelete = () =>
    run(async () => {
      await request('/me', { method: 'DELETE' })
      await signOut()
    })

  return (
    <Section title='Account'>
      <div className='flex flex-wrap items-center gap-2'>
        <Button onClick={() => void signOut()}>Sign out</Button>
        <Button busy={busy} onClick={() => void handleSignOutOthers()}>
          Sign out everywhere else
        </Button>
        {signedOutOthers && <span className='text-zinc-600'>Your other devices are signed out.</span>}
      </div>
      <div className='mt-4 flex flex-col gap-2 rounded-lg border border-red-200 p-3'>
        <p className='font-medium text-red-700'>Delete your account</p>
        <p className='text-zinc-600'>
          You leave every workspace and your messages stay, shown as from “Deleted user”. This cannot be undone.
        </p>
        <Checkbox
          label='I understand'
          checked={confirmed}
          onChange={(event) => {
            setConfirmed(event.target.checked)
          }}
        />
        <div>
          <Button variant='danger' disabled={!confirmed} busy={busy} onClick={() => void handleDelete()}>
            Delete my account
          </Button>
        </div>
      </div>
      <ErrorText error={error} />
    </Section>
  )
}

const SettingsScreen = () => {
  const { me } = useNavigation()

  return (
    <>
      <ScreenHeader title='Settings' description={me.user.name ?? me.user.email ?? undefined} />
      <div className='flex-1 overflow-y-auto px-6'>
        <Section title='Profile'>
          <ProfileForm />
        </Section>
        <Preferences />
        <ChangeEmail />
        <HiddenPeople />
        <RefusedWrites />
        <TestDevice />
        <Account />
      </div>
    </>
  )
}

export default SettingsScreen
