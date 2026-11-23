import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { useQuery } from '@powersync/react'
import { useState } from 'react'
import { type UseFormRegisterReturn, useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import useWorkspaceOptions, { type LabelOption } from '../../data/useWorkspaceOptions.ts'
import { useNavigation } from '../NavigationContext.tsx'

type GroupRow = {
  id: string
  name: string
  applies_to: LabelAppliesTo
  selection: LabelSelection
  workspace_id: string | null
  archived_at: string | null
}

type Scope = 'workspace' | 'organisation'

type GroupForm = {
  name: string
  appliesTo: LabelAppliesTo
  selection: LabelSelection
  scope: Scope
}

type LabelForm = {
  name: string
  appliesTo: LabelAppliesTo
  color: string
  audience: LabelAudience
  shownBesideName: boolean
  scope: Scope
}

const ScopeSelect = ({
  canManageOrganisation,
  ...registration
}: UseFormRegisterReturn & { canManageOrganisation: boolean }) => (
  <Field label='For'>
    <Select {...registration}>
      <option value='workspace'>This workspace</option>
      {canManageOrganisation && <option value='organisation'>The whole organisation</option>}
    </Select>
  </Field>
)

// Makes a label in a group, which then decides what it is for and where it belongs, or standing alone
const NewLabelForm = ({
  group,
  canManageOrganisation,
  onDone,
}: {
  group: GroupRow | null
  canManageOrganisation: boolean
  onDone: () => void
}) => {
  const { workspace } = useNavigation()
  const { register, handleSubmit, watch } = useForm<LabelForm>({
    defaultValues: {
      appliesTo: group?.applies_to ?? LabelAppliesTo.people,
      audience: LabelAudience.everyone,
      scope: 'workspace',
      color: '#4f46e5',
    },
  })
  const { run, busy, error } = useAction()
  const isForPeople = watch('appliesTo') === LabelAppliesTo.people

  const handleCreate = handleSubmit(({ scope, ...values }) =>
    run(async () => {
      await request('/labels', {
        method: 'POST',
        body: {
          ...values,
          groupId: group?.id ?? null,
          organisationId: workspace.organisation_id,
          workspaceId: scope === 'workspace' ? workspace.id : null,
        },
      })
      onDone()
    }),
  )

  return (
    <form className='grid max-w-2xl grid-cols-3 gap-3 rounded-md bg-zinc-50 p-3' onSubmit={handleCreate}>
      <Field label='Name'>
        <Input required autoFocus {...register('name')} />
      </Field>
      {!group && (
        <Field label='Labels'>
          <Select {...register('appliesTo')}>
            <option value={LabelAppliesTo.people}>People</option>
            <option value={LabelAppliesTo.rooms}>Rooms</option>
          </Select>
        </Field>
      )}
      <Field label='Colour'>
        <Input type='color' {...register('color')} />
      </Field>
      <Field label='Who sees it'>
        <Select {...register('audience')}>
          <option value={LabelAudience.everyone}>Everyone</option>
          <option value={LabelAudience.admins}>Admins only</option>
        </Select>
      </Field>
      {!group && <ScopeSelect canManageOrganisation={canManageOrganisation} {...register('scope')} />}
      {isForPeople && <Checkbox label='Show beside people’s names' {...register('shownBesideName')} />}
      <div className='col-span-3 flex items-center gap-2'>
        <Button type='submit' variant='primary' busy={busy}>
          Add label
        </Button>
        <Button variant='ghost' onClick={onDone}>
          Cancel
        </Button>
        <ErrorText error={error} />
      </div>
    </form>
  )
}

const LabelItem = ({
  label,
  groups,
  canManage,
  onRename,
  onMove,
  onArchive,
  onDelete,
}: {
  label: LabelOption
  groups: GroupRow[]
  canManage: boolean
  onRename: (name: string) => void
  onMove: (groupId: string | null) => void
  onArchive: () => void
  onDelete: () => void
}) => {
  // A label moves only to a group for the same kind of thing that belongs where it does
  const destinations = groups.filter(
    (group) =>
      group.id === label.group_id ||
      (!group.archived_at && group.applies_to === label.applies_to && group.workspace_id === label.workspace_id),
  )

  return (
    <div className='flex items-center gap-3'>
      <span className='size-3 shrink-0 rounded-full' style={{ backgroundColor: label.color ?? '#a1a1aa' }} />
      <span className={`flex-1 ${label.archived_at ? 'text-zinc-500 line-through' : ''}`}>
        {label.name}
        <span className='text-xs text-zinc-600'>
          {!label.group_id && ` for ${label.applies_to}`}
          {label.audience === LabelAudience.admins && ', admins only'}
          {!label.workspace_id && ', organisation-wide'}
        </span>
      </span>
      {canManage && (
        <>
          <Select
            className='w-40'
            aria-label={`Group of ${label.name}`}
            value={label.group_id ?? ''}
            onChange={(event) => {
              onMove(event.target.value || null)
            }}
          >
            <option value=''>No group</option>
            {destinations.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
          <Button
            variant='ghost'
            onClick={() => {
              const name = window.prompt('New name', label.name)
              if (name) onRename(name)
            }}
          >
            Rename
          </Button>
          <Button variant='ghost' onClick={onArchive}>
            {label.archived_at ? 'Restore' : 'Archive'}
          </Button>
          {/* The backend refuses a label still in use, and says why */}
          <Button
            variant='ghost'
            onClick={() => {
              if (window.confirm(`Delete ${label.name}?`)) onDelete()
            }}
          >
            Delete
          </Button>
        </>
      )}
    </div>
  )
}

const LabelsTab = () => {
  const { actor, workspace } = useNavigation()
  const { labels } = useWorkspaceOptions(workspace)
  const { data: groups } = useQuery<GroupRow>(
    'SELECT * FROM label_group WHERE organisation_id = ? AND (workspace_id IS NULL OR workspace_id = ?) ORDER BY position, name',
    [workspace.organisation_id, workspace.id],
  )
  const { data: grouping } = useQuery<{ default_grouping: string | null }>(
    'SELECT default_grouping FROM workspace_member WHERE workspace_id = ? AND user_id = ?',
    [workspace.id, actor.userId],
  )
  // Which group's "Add label" form is open, with '' for labels without a group
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const groupForm = useForm<GroupForm>({
    defaultValues: { appliesTo: LabelAppliesTo.rooms, selection: LabelSelection.many, scope: 'workspace' },
  })
  const { run, busy, error } = useAction()
  const canManageOrganisation = can(actor, 'label.manage_organisation', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })
  const canManage = (workspaceId: string | null) => Boolean(workspaceId) || canManageOrganisation
  const defaultGroupIds = parseJsonColumn<string[]>(grouping[0]?.default_grouping ?? null, [])
  const ungrouped = labels.filter((label) => !label.group_id)

  const handleCreateGroup = groupForm.handleSubmit(({ scope, ...values }) =>
    run(async () => {
      await request('/labels/groups', {
        method: 'POST',
        body: {
          ...values,
          organisationId: workspace.organisation_id,
          workspaceId: scope === 'workspace' ? workspace.id : null,
        },
      })
      groupForm.reset()
    }),
  )

  const handleUpdateLabel = (
    labelId: string,
    changes: { name?: string; groupId?: string | null; archived?: boolean },
  ) => run(() => request(`/labels/${labelId}`, { method: 'PATCH', body: changes }))
  const handleUpdateGroup = (groupId: string, changes: { name?: string; archived?: boolean }) =>
    run(() => request(`/labels/groups/${groupId}`, { method: 'PATCH', body: changes }))
  const handleDeleteLabel = (labelId: string) => run(() => request(`/labels/${labelId}`, { method: 'DELETE' }))
  const handleDeleteGroup = (groupId: string) => run(() => request(`/labels/groups/${groupId}`, { method: 'DELETE' }))
  const handleDefaultGrouping = (groupId: string) =>
    run(() =>
      request(`/workspaces/${workspace.id}/default-grouping`, {
        method: 'PUT',
        body: { groupIds: groupId ? [groupId] : [] },
      }),
    )

  const renderLabels = (groupLabels: LabelOption[]) =>
    groupLabels.map((label) => (
      <LabelItem
        key={label.id}
        label={label}
        groups={groups}
        canManage={canManage(label.workspace_id)}
        onRename={(name) => void handleUpdateLabel(label.id, { name })}
        onMove={(groupId) => void handleUpdateLabel(label.id, { groupId })}
        onArchive={() => void handleUpdateLabel(label.id, { archived: !label.archived_at })}
        onDelete={() => void handleDeleteLabel(label.id)}
      />
    ))

  const renderAddLabel = (group: GroupRow | null) => {
    const key = group?.id ?? ''
    if (addingTo === key) {
      return (
        <NewLabelForm
          group={group}
          canManageOrganisation={canManageOrganisation}
          onDone={() => {
            setAddingTo(null)
          }}
        />
      )
    }

    return (
      <button
        className='self-start text-accent-700 hover:underline'
        type='button'
        onClick={() => {
          setAddingTo(key)
        }}
      >
        Add label
      </button>
    )
  }

  return (
    <>
      <ErrorText error={error} />
      {groups.map((group) => {
        const groupLabels = labels.filter((label) => label.group_id === group.id)
        const canManageGroup = canManage(group.workspace_id)

        return (
          <Section
            key={group.id}
            title={group.archived_at ? `${group.name} (archived)` : group.name}
            description={`For ${group.applies_to}, ${group.selection === LabelSelection.one ? 'pick one' : 'pick any'}${group.workspace_id ? '' : ', organisation-wide'}.`}
            actions={
              canManageGroup && (
                <div className='flex gap-1'>
                  <Button
                    variant='ghost'
                    onClick={() => {
                      const name = window.prompt('New name', group.name)
                      if (name) void handleUpdateGroup(group.id, { name })
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    variant='ghost'
                    onClick={() => void handleUpdateGroup(group.id, { archived: !group.archived_at })}
                  >
                    {group.archived_at ? 'Restore' : 'Archive'}
                  </Button>
                  {groupLabels.length === 0 && (
                    <Button
                      variant='ghost'
                      onClick={() => {
                        if (window.confirm(`Delete ${group.name}?`)) void handleDeleteGroup(group.id)
                      }}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              )
            }
          >
            {groupLabels.length === 0 && <p className='text-zinc-600'>No labels in this group yet.</p>}
            {renderLabels(groupLabels)}
            {canManageGroup && !group.archived_at && renderAddLabel(group)}
          </Section>
        )
      })}
      <Section title={groups.length > 0 ? 'Labels without a group' : 'Labels'}>
        {ungrouped.length === 0 && <p className='text-zinc-600'>No labels without a group.</p>}
        {renderLabels(ungrouped)}
        {renderAddLabel(null)}
      </Section>
      <Section
        title='New group'
        description='A group holds related labels. In a pick-one group, a person or room has at most one.'
      >
        <form className='grid max-w-2xl grid-cols-3 gap-3' onSubmit={handleCreateGroup}>
          <Field label='Name'>
            <Input required {...groupForm.register('name')} />
          </Field>
          <Field label='Labels'>
            <Select {...groupForm.register('appliesTo')}>
              <option value={LabelAppliesTo.rooms}>Rooms</option>
              <option value={LabelAppliesTo.people}>People</option>
            </Select>
          </Field>
          <Field label='Each one gets'>
            <Select {...groupForm.register('selection')}>
              <option value={LabelSelection.many}>Any number</option>
              <option value={LabelSelection.one}>At most one</option>
            </Select>
          </Field>
          <ScopeSelect canManageOrganisation={canManageOrganisation} {...groupForm.register('scope')} />
          <div className='col-span-3'>
            <Button type='submit' variant='primary' busy={busy}>
              Make group
            </Button>
          </div>
        </form>
      </Section>
      <Section title='Room list'>
        <Field label='Group everyone’s room list by default by'>
          <Select value={defaultGroupIds[0] ?? ''} onChange={(event) => void handleDefaultGrouping(event.target.value)}>
            <option value=''>Nothing</option>
            {groups
              .filter((group) => group.applies_to === LabelAppliesTo.rooms && !group.archived_at)
              .map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
          </Select>
        </Field>
      </Section>
    </>
  )
}

export default LabelsTab
