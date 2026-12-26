import { ROLE_ACTION_GROUPS } from '@jalwa/client/roleActionGroups'
import { roleDescriptionOf } from '@jalwa/client/rolesToGive'
import type { Role } from '@jalwa/client/workspaceMembers'
import { BUILT_IN_ROLE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, RoleReach } from '@jalwa/shared/roles'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'
import { Badge } from '../components/ui/badge.tsx'
import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Field, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Label } from '../components/ui/label.tsx'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import useRequest from '../components/useRequest.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import SettingsSection from './SettingsSection.tsx'

// keep in sync with listOrganisationRoles in the backend
type OrganisationRole = Role & { people_count: number }

type RoleDialogProps = {
  // Null for a new one
  role: OrganisationRole | null
  onClose: () => void
  onSaved: () => void
}

// A new role, starting with what a standard user may do, or a change to one
const RoleEditDialog = ({ role, onClose, onSaved }: RoleDialogProps) => {
  const { workspace } = useWorkspace()
  const [name, setName] = useState(role?.name ?? '')
  const [actions, setActions] = useState<string[]>(role?.actions ?? [...BUILT_IN_ROLE_ACTIONS[BuiltInRole.member]])
  const [reach, setReach] = useState<string>(role?.reach ?? RoleReach.workspace)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  // Reading every room shows everyone, so such a role reaches the whole workspace
  const readsAll = actions.includes('room.read_all')

  const toggle = (action: string, isOn: boolean) => {
    setActions((current) => (isOn ? [...current, action] : current.filter((held) => held !== action)))
    if (action === 'room.read_all' && isOn) setReach(RoleReach.workspace)
  }

  const handleSave = async () => {
    setIsSaving(true)
    try {
      const path = `/organisations/${workspace.organisation_id}/roles`
      const body = { name, actions, reach }
      await (role ? request(`${path}/${role.id}`, { method: 'PUT', body }) : request(path, { method: 'POST', body }))
      onSaved()
      onClose()
    } catch (saveError) {
      setError(messageOf(saveError))
      setIsSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='max-h-[90vh] overflow-y-auto sm:max-w-xl'>
        <form
          className='flex flex-col gap-5'
          onSubmit={(event) => {
            event.preventDefault()
            void handleSave()
          }}
        >
          <DialogHeader>
            <DialogTitle>{role ? `Change ${role.name}` : 'New role'}</DialogTitle>
            <DialogDescription>
              {role && role.people_count > 0
                ? `${role.people_count === 1 ? 'The person' : `The ${role.people_count} people`} with it get the change within a few minutes.`
                : 'Give it to people from their page under People, or when you invite them.'}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='role-name'>Name</FieldLabel>
            <Input
              id='role-name'
              required
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
          </Field>
          {ROLE_ACTION_GROUPS.map((group) => (
            <fieldset key={group.title} className='flex flex-col gap-2'>
              <legend className='mb-2 text-sm font-medium'>{group.title}</legend>
              {group.actions.map(({ action, label }) => (
                <Label key={action} className='font-normal'>
                  <Checkbox
                    checked={actions.includes(action)}
                    onCheckedChange={(checked) => {
                      toggle(action, checked === true)
                    }}
                  />
                  {label}
                </Label>
              ))}
            </fieldset>
          ))}
          <p className='text-sm text-muted-foreground'>
            What it allows in rooms applies to every room when it reads every room, and otherwise to the rooms they’re
            in.
          </p>
          <fieldset className='flex flex-col gap-2'>
            <legend className='mb-2 text-sm font-medium'>Whom it reaches</legend>
            <RadioGroup aria-label='Whom it reaches' value={reach} onValueChange={setReach}>
              <Label className='font-normal'>
                <RadioGroupItem value={RoleReach.workspace} />
                Everyone in the workspace
              </Label>
              <Label className='items-start font-normal'>
                <RadioGroupItem value={RoleReach.sharedRooms} disabled={readsAll} className='mt-0.5' />
                <span className='flex flex-col gap-0.5'>
                  Only people they share a room with, and owners
                  {readsAll && <span className='text-muted-foreground'>Not for a role that reads every room.</span>}
                </span>
              </Label>
            </RadioGroup>
          </fieldset>
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={isSaving || !name.trim()}>
              {role ? 'Save' : 'Make role'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const peopleCountOf = (count: number) => (count === 1 ? '1 person' : `${count} people`)

/**
 * The organisation's roles, for owners: what each is called and how many people have it, and a dialog to change one
 * or make another. A role someone has can't be deleted. Owners are admins of every workspace whatever the roles say.
 */
const RolesSection = () => {
  const { workspace } = useWorkspace()
  const confirm = useConfirm()
  const path = `/organisations/${workspace.organisation_id}/roles`
  const { data, error, reload } = useRequest<{ roles: OrganisationRole[] }>(path)
  const [editing, setEditing] = useState<OrganisationRole | 'new' | null>(null)

  const handleDelete = async (role: OrganisationRole) => {
    const isConfirmed = await confirm({
      title: `Delete ${role.name}?`,
      description: 'It can’t be given any more.',
      confirmLabel: 'Delete role',
      isDestructive: true,
    })
    if (!isConfirmed) return
    try {
      await request(`${path}/${role.id}`, { method: 'DELETE' })
      reload()
    } catch (deleteError) {
      toast.error(messageOf(deleteError))
    }
  }

  return (
    <SettingsSection
      title='Roles'
      description='What people may do in a workspace. Each person has one role in each workspace they’re in.'
      actions={
        <Button
          variant='outline'
          onClick={() => {
            setEditing('new')
          }}
        >
          New role
        </Button>
      }
    >
      {error && <FieldError>{error}</FieldError>}
      {!data && !error && <Skeleton className='h-24' />}
      {data && (
        <ul className='flex flex-col divide-y rounded-lg border'>
          {data.roles.map((role) => (
            <li key={role.id} className='flex items-center gap-3 px-4 py-2'>
              <div className='flex min-w-0 flex-1 flex-col'>
                <span className='flex items-center gap-2 truncate'>
                  {role.name}
                  {role.built_in && <Badge variant='secondary'>Built in</Badge>}
                </span>
                <span className='text-sm text-muted-foreground'>
                  {[peopleCountOf(role.people_count), roleDescriptionOf(role)].filter(Boolean).join(' · ')}
                </span>
              </div>
              <Button
                variant='ghost'
                size='sm'
                aria-label={`Change ${role.name}`}
                onClick={() => {
                  setEditing(role)
                }}
              >
                Change
              </Button>
              {!role.built_in && (
                <Button
                  variant='ghost'
                  size='sm'
                  aria-label={`Delete ${role.name}`}
                  onClick={() => void handleDelete(role)}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RoleEditDialog
          role={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null)
          }}
          onSaved={reload}
        />
      )}
    </SettingsSection>
  )
}

export default RolesSection
