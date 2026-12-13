import {
  APPLIES_TO_OPTIONS,
  changedOf,
  EVERY_WORKSPACE,
  groupsForLabel,
  LABEL_COLORS,
} from '@jalwa/client/labelSettings'
import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { Check } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { Field, FieldError, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import { Switch } from '../components/ui/switch.tsx'
import useRequest from '../components/useRequest.ts'
import { useNavigation } from '../screens/NavigationContext.tsx'
import { useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'

const NO_GROUP = 'none'
const THIS_WORKSPACE = 'workspace'

// As GET /labels/:id gives it. Whether it shows beside names never syncs, so the form starts from the server's.
type SavedLabel = LabelRow & { shown_beside_name: boolean | null }

type LabelForm = {
  name: string
  appliesTo: LabelAppliesTo
  scope: string
  groupId: string
  color: string | null
  audience: LabelAudience
  isBesideName: boolean
}

type FormProps = {
  // Null for a new one
  label: SavedLabel | null
  groups: LabelGroupRow[]
  canManageOrganisation: boolean
  onClose: () => void
}

const LabelFields = ({ label, groups, canManageOrganisation, onClose }: FormProps) => {
  const { workspace } = useNavigation()
  const confirm = useConfirm()
  const { register, control, handleSubmit, watch, setValue, formState, setError } = useForm<LabelForm>({
    defaultValues: {
      name: label?.name ?? '',
      appliesTo: label?.applies_to ?? LabelAppliesTo.people,
      scope: label && !label.workspace_id ? EVERY_WORKSPACE : THIS_WORKSPACE,
      groupId: label?.group_id ?? NO_GROUP,
      color: label ? label.color : (LABEL_COLORS[0]?.value ?? null),
      audience: label?.audience ?? LabelAudience.everyone,
      isBesideName: label?.shown_beside_name ?? true,
    },
  })
  const [appliesTo, scope, color] = watch(['appliesTo', 'scope', 'color'])
  const isForPeople = appliesTo === LabelAppliesTo.people
  const workspaceId = scope === EVERY_WORKSPACE ? null : workspace.id
  const groupOptions = groupsForLabel(groups, { appliesTo, workspaceId, groupId: label?.group_id ?? null })

  const run = async (change: () => Promise<unknown>) => {
    try {
      await change()
      onClose()
    } catch (error) {
      setError('root', { message: messageOf(error) })
    }
  }

  const handleSave = handleSubmit((form) =>
    run(async () => {
      const values = {
        name: form.name.trim(),
        groupId: form.groupId === NO_GROUP ? null : form.groupId,
        color: form.color,
        audience: form.audience,
        ...(isForPeople && { shownBesideName: form.isBesideName }),
      }
      if (!label) {
        await request('/labels', {
          method: 'POST',
          body: { ...values, appliesTo, organisationId: workspace.organisation_id, workspaceId },
        })
        return
      }

      const saved = {
        name: label.name,
        groupId: label.group_id,
        color: label.color,
        audience: label.audience,
        shownBesideName: label.shown_beside_name ?? undefined,
      }
      await request(`/labels/${label.id}`, { method: 'PATCH', body: changedOf(saved, values) })
    }),
  )

  const handleArchive = async () => {
    if (!label) return
    const isArchiving = !label.archived_at
    if (isArchiving) {
      const isConfirmed = await confirm({
        title: `Archive ${label.name}?`,
        description: isForPeople
          ? 'It stops showing, and nobody else can be given it. Everyone stays in the rooms it added them to. You can restore it later.'
          : 'It stops showing, and can’t be put on more rooms. You can restore it later.',
        confirmLabel: 'Archive label',
      })
      if (!isConfirmed) return
    }
    await run(() => request(`/labels/${label.id}`, { method: 'PATCH', body: { archived: isArchiving } }))
  }

  // The backend refuses a label still in use, and says why
  const handleDelete = async () => {
    if (!label) return
    const isConfirmed = await confirm({
      title: `Delete ${label.name}?`,
      description: 'This can’t be undone. A label still in use can’t be deleted, so archive it instead.',
      confirmLabel: 'Delete label',
      isDestructive: true,
    })
    if (isConfirmed) await run(() => request(`/labels/${label.id}`, { method: 'DELETE' }))
  }

  return (
    <form className='flex flex-col gap-5' onSubmit={(event) => void handleSave(event)}>
      <Field>
        <FieldLabel htmlFor='label-name'>Name</FieldLabel>
        <Input id='label-name' required autoFocus {...register('name')} />
      </Field>
      {!label && (
        <div className='grid grid-cols-2 gap-4'>
          <Field>
            <FieldLabel htmlFor='label-for'>For</FieldLabel>
            <Controller
              control={control}
              name='appliesTo'
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    field.onChange(value)
                    setValue('groupId', NO_GROUP)
                  }}
                >
                  <SelectTrigger id='label-for' className='w-full'>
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
              <FieldLabel htmlFor='label-scope'>Used in</FieldLabel>
              <Controller
                control={control}
                name='scope'
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value)
                      setValue('groupId', NO_GROUP)
                    }}
                  >
                    <SelectTrigger id='label-scope' className='w-full'>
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
      <div className='grid grid-cols-2 gap-4'>
        <Field>
          <FieldLabel htmlFor='label-group'>Group</FieldLabel>
          <Controller
            control={control}
            name='groupId'
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id='label-group' className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_GROUP}>No group</SelectItem>
                  {groupOptions.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='label-audience'>Who sees it</FieldLabel>
          <Controller
            control={control}
            name='audience'
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id='label-audience' className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={LabelAudience.everyone}>Everyone</SelectItem>
                  <SelectItem value={LabelAudience.admins}>Admins only</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel id='label-colour'>Colour</FieldLabel>
        <div role='radiogroup' aria-labelledby='label-colour' className='flex gap-2'>
          {LABEL_COLORS.map((option) => (
            <button
              key={option.value}
              type='button'
              role='radio'
              aria-checked={color === option.value}
              aria-label={option.name}
              className='flex size-7 items-center justify-center rounded-full text-white outline-offset-2 focus-visible:outline-2'
              style={{ backgroundColor: option.value }}
              onClick={() => {
                setValue('color', option.value, { shouldDirty: true })
              }}
            >
              {color === option.value && <Check className='size-4' />}
            </button>
          ))}
        </div>
      </Field>
      {isForPeople && (
        <Field orientation='horizontal'>
          <Controller
            control={control}
            name='isBesideName'
            render={({ field }) => (
              <Switch id='label-beside-name' checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
          <FieldLabel htmlFor='label-beside-name'>Show beside people’s names</FieldLabel>
        </Field>
      )}
      {formState.errors.root && <FieldError>{formState.errors.root.message}</FieldError>}
      <DialogFooter className='sm:justify-between'>
        <div className='flex gap-2'>
          {label && (
            <>
              <Button type='button' variant='outline' onClick={() => void handleArchive()}>
                {label.archived_at ? 'Restore' : 'Archive'}
              </Button>
              <Button type='button' variant='ghost' className='text-destructive' onClick={() => void handleDelete()}>
                Delete
              </Button>
            </>
          )}
        </div>
        <div className='flex gap-2'>
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button type='submit' disabled={formState.isSubmitting}>
            {label ? 'Save' : 'Make label'}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

// Starts from the server's copy of a label, as whether it shows beside names never syncs
const SavedLabelFields = ({ labelId, ...props }: Omit<FormProps, 'label'> & { labelId: string }) => {
  const { data, error } = useRequest<{ label: SavedLabel }>(`/labels/${labelId}`)
  if (error) return <FieldError>{error}</FieldError>
  if (!data) return <Skeleton className='h-64' />
  return <LabelFields label={data.label} {...props} />
}

type Props = {
  // Null for a new one
  labelId: string | null
  groups: LabelGroupRow[]
  canManageOrganisation: boolean
  onClose: () => void
}

// Makes a label or changes one. What it is for and where it is used are set once, as the backend never moves them.
const LabelDialog = ({ labelId, ...props }: Props) => (
  <Dialog
    open
    onOpenChange={(isOpen) => {
      if (!isOpen) props.onClose()
    }}
  >
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{labelId ? 'Label' : 'New label'}</DialogTitle>
      </DialogHeader>
      {labelId ? <SavedLabelFields labelId={labelId} {...props} /> : <LabelFields label={null} {...props} />}
    </DialogContent>
  </Dialog>
)

export default LabelDialog
