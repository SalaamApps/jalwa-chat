import { APPLIES_TO_OPTIONS, changedOf, EVERY_WORKSPACE } from '@jalwa/client/labelSettings'
import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import { LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import { Controller, useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import { useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'

const THIS_WORKSPACE = 'workspace'

type GroupForm = { name: string; appliesTo: LabelAppliesTo; scope: string; selection: LabelSelection }

type Props = {
  // Null for a new one
  group: LabelGroupRow | null
  // Whether it holds any label, archived ones included, as the backend deletes only an empty group
  hasLabels: boolean
  canManageOrganisation: boolean
  onClose: () => void
}

// Makes a group of labels or changes one. What it is for and where it is used are set once.
const LabelGroupDialog = ({ group, hasLabels, canManageOrganisation, onClose }: Props) => {
  const { workspace } = useNavigation()
  const confirm = useConfirm()
  const { register, control, handleSubmit, formState, setError } = useForm<GroupForm>({
    defaultValues: {
      name: group?.name ?? '',
      appliesTo: group?.applies_to ?? LabelAppliesTo.rooms,
      scope: group && !group.workspace_id ? EVERY_WORKSPACE : THIS_WORKSPACE,
      selection: group?.selection ?? LabelSelection.many,
    },
  })

  const run = async (change: () => Promise<unknown>) => {
    try {
      await change()
      onClose()
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  }

  const handleSave = handleSubmit(({ name, appliesTo, scope, selection }) =>
    run(async () => {
      if (!group) {
        await request('/labels/groups', {
          method: 'POST',
          body: {
            name: name.trim(),
            appliesTo,
            selection,
            organisationId: workspace.organisation_id,
            workspaceId: scope === EVERY_WORKSPACE ? null : workspace.id,
          },
        })
        return
      }

      const changes = changedOf({ name: group.name, selection: group.selection }, { name: name.trim(), selection })
      await request(`/labels/groups/${group.id}`, { method: 'PATCH', body: changes })
    }),
  )

  const handleArchive = async () => {
    if (!group) return
    const isArchiving = !group.archived_at
    if (isArchiving) {
      const isConfirmed = await confirm({
        title: `Archive ${group.name}?`,
        description: 'It stops showing, with its labels, and takes no more. You can restore it later.',
        confirmLabel: 'Archive group',
      })
      if (!isConfirmed) return
    }
    await run(() => request(`/labels/groups/${group.id}`, { method: 'PATCH', body: { archived: isArchiving } }))
  }

  const handleDelete = async () => {
    if (!group) return
    const isConfirmed = await confirm({
      title: `Delete ${group.name}?`,
      description: 'This can’t be undone.',
      confirmLabel: 'Delete group',
      isDestructive: true,
    })
    if (isConfirmed) await run(() => request(`/labels/groups/${group.id}`, { method: 'DELETE' }))
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{group ? 'Group' : 'New group'}</DialogTitle>
        </DialogHeader>
        <form className='flex flex-col gap-5' onSubmit={(event) => void handleSave(event)}>
          <Field>
            <FieldLabel htmlFor='group-name'>Name</FieldLabel>
            <Input id='group-name' required autoFocus placeholder='Such as Year group' {...register('name')} />
          </Field>
          {!group && (
            <div className='grid grid-cols-2 gap-4'>
              <Field>
                <FieldLabel htmlFor='group-for'>For</FieldLabel>
                <Controller
                  control={control}
                  name='appliesTo'
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id='group-for' className='w-full'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {APPLIES_TO_OPTIONS.map((option) => (
                          <SelectItem key={option.id} value={option.id}>
                            {option.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              {canManageOrganisation && (
                <Field>
                  <FieldLabel htmlFor='group-scope'>Used in</FieldLabel>
                  <Controller
                    control={control}
                    name='scope'
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id='group-scope' className='w-full'>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={THIS_WORKSPACE}>This workspace</SelectItem>
                          <SelectItem value={EVERY_WORKSPACE}>Every workspace</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              )}
            </div>
          )}
          <Field>
            <FieldLabel htmlFor='group-selection'>Each one has</FieldLabel>
            <Controller
              control={control}
              name='selection'
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id='group-selection' className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={LabelSelection.many}>Any number</SelectItem>
                    <SelectItem value={LabelSelection.one}>One at most</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            <FieldDescription>
              One at most suits a year group or a class: giving another replaces the first.
            </FieldDescription>
          </Field>
          {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
          <DialogFooter className='sm:justify-between'>
            <div className='flex gap-2'>
              {group && (
                <Button type='button' variant='outline' onClick={() => void handleArchive()}>
                  {group.archived_at ? 'Restore' : 'Archive'}
                </Button>
              )}
              {group && !hasLabels && (
                <Button type='button' variant='ghost' className='text-destructive' onClick={() => void handleDelete()}>
                  Delete
                </Button>
              )}
            </div>
            <div className='flex gap-2'>
              <Button type='button' variant='outline' onClick={onClose}>
                Cancel
              </Button>
              <Button type='submit' disabled={formState.isSubmitting}>
                {group ? 'Save' : 'Make group'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default LabelGroupDialog
