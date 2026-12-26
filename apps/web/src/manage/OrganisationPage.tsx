import { blockedWordsOf, retentionOptionsOf } from '@jalwa/client/organisationSettings'
import { isOwner, memberNameOf } from '@jalwa/client/workspaceMembers'
import can from '@jalwa/shared/permissions/can'
import { Link } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { Badge } from '../components/ui/badge.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import useRequest from '../components/useRequest.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { BILLING_URL } from '../settings.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import ManagePage from './ManagePage.tsx'
import RolesSection from './RolesSection.tsx'
import messageOf from '../components/messageOf.ts'
import SettingsSection from './SettingsSection.tsx'
import TimeZoneSelect from './TimeZoneSelect.tsx'
import useWorkspaceMembers from './useWorkspaceMembers.ts'

// keep in sync with GET /organisations/:id in the backend
type OrganisationSettings = { name: string; handle: string; archiveRetentionDays: number }

type NameForm = { name: string; handle: string }

const NameAndHandle = ({ settings, onSaved }: { settings: OrganisationSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const { reloadMe } = useSession()
  const confirm = useConfirm()
  const { register, handleSubmit, formState, setError } = useForm<NameForm>({
    values: { name: settings.name, handle: settings.handle },
  })

  const handleSave = handleSubmit(async ({ name, handle }) => {
    if (handle !== settings.handle) {
      const isConfirmed = await confirm({
        title: `Change the handle to ${handle}?`,
        description: `Managed accounts type it to sign in, so every sign-in slip handed out with ${settings.handle} stops working. Hand out new slips.`,
        confirmLabel: 'Change the handle',
        isDestructive: true,
      })
      if (!isConfirmed) return
    }

    try {
      await request(`/organisations/${workspace.organisation_id}`, { method: 'PATCH', body: { name, handle } })
      // Names and handles come from /me, so it loads again to show the new ones
      await reloadMe()
      onSaved()
      toast.success('Saved.')
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  })

  return (
    <SettingsSection title='Name and handle' description='Managed accounts sign in with their username and the handle.'>
      <form className='flex flex-wrap items-end gap-4' onSubmit={(event) => void handleSave(event)}>
        <Field className='w-64'>
          <FieldLabel htmlFor='organisation-name'>Organisation name</FieldLabel>
          <Input id='organisation-name' required {...register('name')} />
        </Field>
        <Field className='w-64'>
          <FieldLabel htmlFor='organisation-handle'>Handle</FieldLabel>
          <Input id='organisation-handle' required {...register('handle')} />
        </Field>
        <Button type='submit' disabled={formState.isSubmitting || !formState.isDirty}>
          Save
        </Button>
      </form>
      {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
    </SettingsSection>
  )
}

type WorkspaceForm = { name: string; timeZone: string }

type WorkspaceDialogProps = {
  // Null for a new one
  workspaceToRename: { id: string; name: string } | null
  onClose: () => void
}

// A new workspace, starting in this browser's time zone, or a new name for one
const WorkspaceDialog = ({ workspaceToRename, onClose }: WorkspaceDialogProps) => {
  const { workspace } = useWorkspace()
  const { reloadMe } = useSession()
  const { register, control, handleSubmit, formState, setError } = useForm<WorkspaceForm>({
    defaultValues: {
      name: workspaceToRename?.name ?? '',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  })

  const handleSave = handleSubmit(async ({ name, timeZone }) => {
    try {
      await (workspaceToRename
        ? request(`/workspaces/${workspaceToRename.id}`, { method: 'PATCH', body: { name } })
        : request(`/organisations/${workspace.organisation_id}/workspaces`, {
            method: 'POST',
            body: { name, timeZone },
          }))
      await reloadMe()
      onClose()
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent>
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleSave(event)}>
          <DialogHeader>
            <DialogTitle>{workspaceToRename ? `Rename ${workspaceToRename.name}` : 'New workspace'}</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='workspace-dialog-name'>Name</FieldLabel>
            <Input id='workspace-dialog-name' required autoFocus {...register('name')} />
          </Field>
          {!workspaceToRename && (
            <Field>
              <FieldLabel htmlFor='workspace-dialog-time-zone'>Time zone</FieldLabel>
              <Controller
                control={control}
                name='timeZone'
                render={({ field }) => (
                  <TimeZoneSelect id='workspace-dialog-time-zone' value={field.value} onChange={field.onChange} />
                )}
              />
              <FieldDescription>
                Owners are admins of every workspace, so it opens for you straight away.
              </FieldDescription>
            </Field>
          )}
          {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={formState.isSubmitting}>
              {workspaceToRename ? 'Rename' : 'Make workspace'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const Workspaces = () => {
  const { me, actor, workspace } = useWorkspace()
  const [editing, setEditing] = useState<{ id: string; name: string } | 'new' | null>(null)
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisation_id } as const
  const workspaces = me.workspaces.filter(($workspace) => $workspace.organisation_id === workspace.organisation_id)

  return (
    <SettingsSection
      title='Workspaces'
      description='Each has its own people and rooms. Owners are admins of all of them.'
      actions={
        can(actor, 'workspace.create', organisationTarget) && (
          <Button
            variant='outline'
            onClick={() => {
              setEditing('new')
            }}
          >
            New workspace
          </Button>
        )
      }
    >
      <ul className='flex flex-col divide-y rounded-lg border'>
        {workspaces.map(($workspace) => (
          <li key={$workspace.id} className='flex items-center gap-3 px-4 py-2'>
            <Link
              to='/w/$workspaceId/manage/settings'
              params={{ workspaceId: $workspace.id }}
              className='min-w-0 flex-1 truncate hover:underline'
            >
              {$workspace.name}
            </Link>
            {$workspace.id === workspace.id && <Badge variant='secondary'>Open now</Badge>}
            {can(actor, 'workspace.manage', organisationTarget) && (
              <Button
                variant='ghost'
                size='sm'
                onClick={() => {
                  setEditing({ id: $workspace.id, name: $workspace.name })
                }}
              >
                Rename
              </Button>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <WorkspaceDialog
          workspaceToRename={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null)
          }}
        />
      )}
    </SettingsSection>
  )
}

// Owners are in every workspace, so the open one's people hold them all
const Owners = () => {
  const { workspace } = useWorkspace()
  const { members } = useWorkspaceMembers(workspace.id)
  const owners = (members ?? []).filter(isOwner)

  return (
    <SettingsSection
      title='Owners'
      description='Owners run the whole organisation. Make someone an owner from their page under People.'
    >
      {!members && <Skeleton className='h-16' />}
      <ul className='flex flex-wrap gap-2'>
        {owners.map((owner) => (
          <li key={owner.id}>
            <Link
              to='/w/$workspaceId/manage/people/$userId'
              params={{ workspaceId: workspace.id, userId: owner.id }}
              className='inline-flex rounded-md border px-3 py-1.5 text-sm hover:bg-muted/50'
            >
              {memberNameOf(owner)}
            </Link>
          </li>
        ))}
      </ul>
    </SettingsSection>
  )
}

const ArchiveRetention = ({ settings, onSaved }: { settings: OrganisationSettings; onSaved: () => void }) => {
  const { workspace } = useWorkspace()
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const options = retentionOptionsOf(settings.archiveRetentionDays)

  const handleChange = async (value: string) => {
    const days = Number(value)
    if (days < settings.archiveRetentionDays) {
      const label = options.find((option) => option.value === value)?.label ?? `${value} days`
      const isConfirmed = await confirm({
        title: `Keep messages for ${label}?`,
        description: `Everything in the archive older than ${label} is removed within the hour, for good.`,
        confirmLabel: 'Keep for less',
        isDestructive: true,
      })
      if (!isConfirmed) return
    }

    setSaving(true)
    try {
      await request(`/organisations/${workspace.organisation_id}`, {
        method: 'PATCH',
        body: { archiveRetentionDays: days },
      })
      onSaved()
    } catch (error) {
      toast.error(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsSection
      title='Archive'
      description='How long what messages said before they were edited or deleted stays for admins to read.'
    >
      <Field className='w-56'>
        <FieldLabel htmlFor='retention'>Keep for</FieldLabel>
        <Select
          value={String(settings.archiveRetentionDays)}
          disabled={saving}
          onValueChange={(value) => void handleChange(value)}
        >
          <SelectTrigger id='retention' className='w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </SettingsSection>
  )
}

const BlockedWords = () => {
  const { workspace } = useWorkspace()
  const path = `/organisations/${workspace.organisation_id}/blocked-words`
  const { data, error, reload } = useRequest<{ words: string[] }>(path)
  const [typed, setTyped] = useState('')
  const [saving, setSaving] = useState(false)

  // Reads the list again and changes only these words, so another owner's change since the page opened stays
  const change = async (words: string[], { isAdding }: { isAdding: boolean }) => {
    setSaving(true)
    try {
      const current = await request<{ words: string[] }>(path)
      const next = isAdding ? [...current.words, ...words] : current.words.filter((word) => !words.includes(word))
      await request(path, { method: 'PUT', body: { words: next } })
      reload()
      return true
    } catch (caught) {
      toast.error(messageOf(caught))
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleAdd = async () => {
    const words = blockedWordsOf(typed)
    if (words.length === 0) return
    if (await change(words, { isAdding: true })) setTyped('')
  }

  return (
    <SettingsSection
      title='Blocked words'
      description='Starred out of every message in the organisation as it is sent. Each is one word, in any case.'
    >
      <form
        className='flex max-w-xl gap-2'
        onSubmit={(event) => {
          event.preventDefault()
          void handleAdd()
        }}
      >
        <Input
          aria-label='Words to block'
          placeholder='Words, split by spaces or commas'
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value)
          }}
        />
        <Button type='submit' variant='outline' disabled={saving || !typed.trim()}>
          Block
        </Button>
      </form>
      {error && <FieldError>{error}</FieldError>}
      {data?.words.length === 0 && <p className='text-sm text-muted-foreground'>No words are blocked.</p>}
      {data && data.words.length > 0 && (
        <ul className='flex flex-wrap gap-2'>
          {data.words.map((word) => (
            <li key={word}>
              <Badge variant='secondary' className='gap-1 pr-1'>
                {word}
                <button
                  type='button'
                  aria-label={`Stop blocking ${word}`}
                  className='rounded-sm hover:bg-muted-foreground/20'
                  disabled={saving}
                  onClick={() => void change([word], { isAdding: false })}
                >
                  <X className='size-3' />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  )
}

/**
 * The organisation's own settings, for owners: its name and handle, its workspaces, owners and roles, how long the archive
 * keeps messages and the words blocked everywhere, with the subscription link where the server has one.
 */
const OrganisationPage = () => {
  const { workspace } = useWorkspace()
  const { data, error, reload } = useRequest<{ organisation: OrganisationSettings }>(
    `/organisations/${workspace.organisation_id}`,
  )
  const settings = data?.organisation

  return (
    <ManagePage
      title='Organisation'
      description={settings && `${settings.name}, handle ${settings.handle}`}
      actions={
        BILLING_URL && (
          <Button variant='outline' asChild>
            <a href={BILLING_URL} target='_blank' rel='noreferrer'>
              Manage subscription
            </a>
          </Button>
        )
      }
    >
      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!settings && !error && <Skeleton className='h-40' />}
      {settings && (
        <>
          <NameAndHandle settings={settings} onSaved={reload} />
          <Workspaces />
          <Owners />
          <RolesSection />
          <ArchiveRetention settings={settings} onSaved={reload} />
          <BlockedWords />
        </>
      )}
    </ManagePage>
  )
}

export default OrganisationPage
