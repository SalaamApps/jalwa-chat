import { isAdmin, isSuspended, memberNameOf } from '@jalwa/client/workspaceMembers'
import can from '@jalwa/shared/permissions/can'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { Button } from '../components/ui/button.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import { Switch } from '../components/ui/switch.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import useRequest from '../components/useRequest.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { SUPPORT_EMAIL } from '../settings.ts'
import ManagePage from './ManagePage.tsx'
import SettingsSection from './SettingsSection.tsx'
import TimeZoneSelect from './TimeZoneSelect.tsx'
import messageOf from '../components/messageOf.ts'
import useWorkspaceMembers from './useWorkspaceMembers.ts'

// keep in sync with readWorkspaceSettings in the backend
type WorkspaceSettings = {
  name: string
  time_zone: string
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  admins_hold_all: boolean
  support_enabled: boolean
  support_pushes_off_user_ids: string[]
}

const BYTES_PER_MB = 1000 * 1000
const MS_PER_SECOND = 1000

type NameForm = { name: string; timeZone: string }

const NameAndTimeZone = ({ settings, onSaved }: { settings: WorkspaceSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const { reloadMe } = useSession()
  const { register, control, handleSubmit, formState, setError, reset } = useForm<NameForm>({
    defaultValues: { name: settings.name, timeZone: settings.time_zone },
  })
  const handleSave = handleSubmit(async ({ name, timeZone }) => {
    try {
      await request(`/workspaces/${workspace.id}`, { method: 'PATCH', body: { name, timeZone } })
      // Names come from /me, so it loads again to show the new one
      await reloadMe()
      reset({ name, timeZone })
      onSaved()
      toast.success('Saved.')
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  })

  return (
    <SettingsSection
      title='Name and time zone'
      description='Everyone sees a new name the next time their app loads. Quiet hours and daily digests follow the time zone.'
    >
      <form className='flex flex-wrap items-end gap-4' onSubmit={(event) => void handleSave(event)}>
        <Field className='w-64'>
          <FieldLabel htmlFor='workspace-name'>Workspace name</FieldLabel>
          <Input id='workspace-name' required {...register('name')} />
        </Field>
        <Field className='w-64'>
          <FieldLabel htmlFor='workspace-time-zone'>Time zone</FieldLabel>
          <Controller
            control={control}
            name='timeZone'
            render={({ field }) => (
              <TimeZoneSelect id='workspace-time-zone' value={field.value} onChange={field.onChange} />
            )}
          />
        </Field>
        <Button type='submit' disabled={formState.isSubmitting || !formState.isDirty}>
          Save
        </Button>
      </form>
      {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
    </SettingsSection>
  )
}

type QuietHoursForm = { start: string; end: string }

const QuietHours = ({ settings, onSaved }: { settings: WorkspaceSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const { register, handleSubmit, formState, setError, reset } = useForm<QuietHoursForm>({
    defaultValues: { start: settings.quiet_hours_start ?? '', end: settings.quiet_hours_end ?? '' },
  })
  const isSet = Boolean(settings.quiet_hours_start && settings.quiet_hours_end)

  const save = async (start: string | null, end: string | null) => {
    try {
      await request(`/workspaces/${workspace.id}/quiet-hours`, { method: 'PUT', body: { start, end } })
      reset({ start: start ?? '', end: end ?? '' })
      onSaved()
      toast.success(start ? 'Quiet hours set.' : 'Quiet hours turned off.')
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  }

  const handleSave = handleSubmit(({ start, end }) => save(start || null, end || null))

  return (
    <SettingsSection
      title='Quiet hours'
      description={
        isSet
          ? `No pushes from ${settings.quiet_hours_start ?? ''} until ${settings.quiet_hours_end ?? ''}, ${settings.time_zone} time, except @important.`
          : 'Off. Set them to hold pushes at night, except @important.'
      }
    >
      <form className='flex flex-wrap items-end gap-4' onSubmit={(event) => void handleSave(event)}>
        <Field className='w-36'>
          <FieldLabel htmlFor='quiet-start'>From</FieldLabel>
          <Input id='quiet-start' type='time' required {...register('start')} />
        </Field>
        <Field className='w-36'>
          <FieldLabel htmlFor='quiet-end'>Until</FieldLabel>
          <Input id='quiet-end' type='time' required {...register('end')} />
        </Field>
        <Button type='submit' disabled={formState.isSubmitting || !formState.isDirty}>
          Save quiet hours
        </Button>
        {isSet && (
          <Button
            type='button'
            variant='outline'
            disabled={formState.isSubmitting}
            onClick={() => void save(null, null)}
          >
            Turn off
          </Button>
        )}
      </form>
      {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
    </SettingsSection>
  )
}

const AdminDevices = ({ settings, onSaved }: { settings: WorkspaceSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const { members } = useWorkspaceMembers(workspace.id)
  const [saving, setSaving] = useState(false)
  const admins = (members ?? []).filter(isAdmin)
  const megabytes = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 })
  const seconds = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'second', maximumFractionDigits: 0 })

  const handleChange = async (holdAll: boolean) => {
    setSaving(true)
    try {
      await request(`/workspaces/${workspace.id}/admin-devices`, { method: 'PUT', body: { holdAll } })
      onSaved()
    } catch (error) {
      toast.error(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsSection
      title='What admins’ devices hold'
      description='Off, admins hold the rooms they joined and a preview of the rest, and a room comes onto their device when they open it. Turn it off when their phones fill up or take long to start.'
    >
      <Field orientation='horizontal'>
        <Switch
          id='admins-hold-all'
          checked={settings.admins_hold_all}
          disabled={saving}
          onCheckedChange={(checked) => void handleChange(checked)}
        />
        <FieldLabel htmlFor='admins-hold-all'>Admins’ devices hold every room</FieldLabel>
      </Field>
      {admins.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Admin</TableHead>
              <TableHead>Largest device</TableHead>
              <TableHead>First sync took</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {admins.map((admin) => (
              <TableRow key={admin.id}>
                <TableCell>{memberNameOf(admin)}</TableCell>
                <TableCell>
                  {admin.health.databaseBytes === null
                    ? 'Not reported'
                    : megabytes.format(admin.health.databaseBytes / BYTES_PER_MB)}
                </TableCell>
                <TableCell>
                  {admin.health.firstSyncMs === null
                    ? 'Not reported'
                    : seconds.format(admin.health.firstSyncMs / MS_PER_SECOND)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <FieldDescription>
        The phone app reports these. The web app keeps nothing between visits worth counting.
      </FieldDescription>
    </SettingsSection>
  )
}

const MessageTheAdmins = ({ settings, onSaved }: { settings: WorkspaceSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const [saving, setSaving] = useState(false)

  const handleChange = async (enabled: boolean) => {
    setSaving(true)
    try {
      await request(`/workspaces/${workspace.id}/support-enabled`, { method: 'PUT', body: { enabled } })
      onSaved()
    } catch (error) {
      toast.error(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsSection
      title='Message the admins'
      description='On, anyone in the workspace can start a private conversation with its admins. Off, nobody starts a new one, and those already started stay so you can answer them.'
    >
      <Field orientation='horizontal'>
        <Switch
          id='support-enabled'
          checked={settings.support_enabled}
          disabled={saving}
          onCheckedChange={(checked) => void handleChange(checked)}
        />
        <FieldLabel htmlFor='support-enabled'>People can message the admins</FieldLabel>
      </Field>
    </SettingsSection>
  )
}

const SupportPushes = ({ settings, onSaved }: { settings: WorkspaceSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const { members } = useWorkspaceMembers(workspace.id)
  const [savingUserId, setSavingUserId] = useState<string | null>(null)
  // As the backend counts them: a guest whose time is up runs the workspace no more
  const admins = (members ?? []).filter(
    (member) =>
      isAdmin(member) && !isSuspended(member) && (!member.expires_at || new Date(member.expires_at) > new Date()),
  )
  const offIds = new Set(settings.support_pushes_off_user_ids)
  const onCount = admins.filter((admin) => !offIds.has(admin.id)).length

  const handleChange = async (userId: string, on: boolean) => {
    setSavingUserId(userId)
    try {
      await request(`/workspaces/${workspace.id}/support-pushes/${userId}`, { method: 'PUT', body: { on } })
      onSaved()
    } catch (error) {
      toast.error(messageOf(error))
    } finally {
      setSavingUserId(null)
    }
  }

  return (
    <SettingsSection
      title='Support notifications'
      description='Which admins get a notification when someone messages the admins or reports a message to them. Every admin still sees each conversation in the support inbox. Someone always gets them, so the last admin on stays on.'
    >
      {admins.map((admin) => {
        const on = !offIds.has(admin.id)
        const id = `support-pushes-${admin.id}`
        return (
          <Field key={admin.id} orientation='horizontal'>
            <Switch
              id={id}
              checked={on}
              disabled={savingUserId !== null || (on && onCount <= 1)}
              onCheckedChange={(checked) => void handleChange(admin.id, checked)}
            />
            <FieldLabel htmlFor={id}>{memberNameOf(admin)}</FieldLabel>
          </Field>
        )
      })}
    </SettingsSection>
  )
}

/**
 * The workspace's own settings, each part shown to whoever may change it: its name and time zone for owners, quiet
 * hours, Message the admins and who gets support notifications for admins, and what admins' devices hold for owners. Deleting it goes through support for now.
 */
const SettingsPage = () => {
  const { actor, workspace } = useWorkspace()
  const { data, error, reload } = useRequest<{ workspace: WorkspaceSettings }>(`/workspaces/${workspace.id}`)
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisation_id } as const
  const canManage = can(actor, 'workspace.manage', organisationTarget)
  const canEdit = can(actor, 'workspace.edit', { ...organisationTarget, type: 'workspace', workspaceId: workspace.id })
  const canEditOrganisation = can(actor, 'organisation.edit', organisationTarget)
  const settings = data?.workspace

  return (
    <ManagePage title='Workspace settings'>
      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!settings && !error && <Skeleton className='h-40' />}
      {settings && (
        <>
          {canManage && <NameAndTimeZone settings={settings} onSaved={reload} />}
          {canEdit && <QuietHours settings={settings} onSaved={reload} />}
          {canEdit && <MessageTheAdmins settings={settings} onSaved={reload} />}
          {canEdit && <SupportPushes settings={settings} onSaved={reload} />}
          {canEditOrganisation && <AdminDevices settings={settings} onSaved={reload} />}
          {canManage && (
            <SettingsSection
              title='Delete the workspace'
              description={
                SUPPORT_EMAIL ? (
                  <>
                    To delete it, with its rooms and messages, write to{' '}
                    <a className='underline' href={`mailto:${SUPPORT_EMAIL}`}>
                      {SUPPORT_EMAIL}
                    </a>
                    .
                  </>
                ) : (
                  'To delete it, with its rooms and messages, ask whoever runs your Jalwa server.'
                )
              }
            />
          )}
        </>
      )}
    </ManagePage>
  )
}

export default SettingsPage
