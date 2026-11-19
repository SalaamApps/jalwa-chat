import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { useQuery } from '@powersync/react'
import { useForm } from 'react-hook-form'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import parseJsonColumn from '../../data/parseJsonColumn.ts'
import useWorkspaceOptions from '../../data/useWorkspaceOptions.ts'
import { useNavigation } from '../NavigationContext.tsx'

type GroupRow = {
  id: string
  name: string
  applies_to: LabelAppliesTo
  selection: LabelSelection
  workspace_id: string | null
  archived_at: string | null
}

type GroupForm = {
  name: string
  appliesTo: LabelAppliesTo
  selection: LabelSelection
  scope: 'workspace' | 'organisation'
}

type LabelForm = {
  name: string
  appliesTo: LabelAppliesTo
  groupId: string
  color: string
  audience: LabelAudience
  shownBesideName: boolean
  scope: 'workspace' | 'organisation'
}

const LabelsTab = () => {
  const { actor, workspace } = useNavigation()
  const { labels } = useWorkspaceOptions(workspace)
  const { data: groups } = useQuery<GroupRow>(
    'SELECT * FROM label_group WHERE organisation_id = ? AND (workspace_id IS NULL OR workspace_id = ?) ORDER BY position, name',
    [workspace.organisation_id, workspace.id],
  )
  const { data: grouping } = useQuery<{ default_grouping: string | null }>(
    'SELECT default_grouping FROM workspace_member WHERE workspace_id = ?',
    [workspace.id],
  )
  const groupForm = useForm<GroupForm>({
    defaultValues: { appliesTo: LabelAppliesTo.rooms, selection: LabelSelection.many, scope: 'workspace' },
  })
  const labelForm = useForm<LabelForm>({
    defaultValues: {
      appliesTo: LabelAppliesTo.people,
      audience: LabelAudience.everyone,
      scope: 'workspace',
      color: '#4f46e5',
      groupId: '',
    },
  })
  const { run, busy, error } = useAction()
  const canManageOrganisation = can(actor, 'label.manage_organisation', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })
  const defaultGroupIds = parseJsonColumn<string[]>(grouping[0]?.default_grouping ?? null, [])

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

  const handleCreateLabel = labelForm.handleSubmit(({ scope, groupId, ...values }) =>
    run(async () => {
      await request('/labels', {
        method: 'POST',
        body: {
          ...values,
          groupId: groupId || null,
          organisationId: workspace.organisation_id,
          workspaceId: scope === 'workspace' ? workspace.id : null,
        },
      })
      labelForm.reset()
    }),
  )

  const handleRenameLabel = (labelId: string, name: string) =>
    run(() => request(`/labels/${labelId}`, { method: 'PATCH', body: { name } }))
  const handleArchiveLabel = (labelId: string, archived: boolean) =>
    run(() => request(`/labels/${labelId}`, { method: 'PATCH', body: { archived } }))
  const handleArchiveGroup = (groupId: string, archived: boolean) =>
    run(() => request(`/labels/groups/${groupId}`, { method: 'PATCH', body: { archived } }))
  const handleDefaultGrouping = (groupId: string) =>
    run(() =>
      request(`/workspaces/${workspace.id}/default-grouping`, {
        method: 'PUT',
        body: { groupIds: groupId ? [groupId] : [] },
      }),
    )

  const scopeSelect = (registration: ReturnType<typeof groupForm.register>) => (
    <Field label='For'>
      <Select {...registration}>
        <option value='workspace'>This workspace</option>
        {canManageOrganisation && <option value='organisation'>The whole organisation</option>}
      </Select>
    </Field>
  )

  return (
    <>
      <ErrorText error={error} />
      <Section title='Labels'>
        {labels.length === 0 && <p className='text-zinc-600'>No labels yet.</p>}
        {labels.map((label) => (
          <div key={label.id} className='flex items-center gap-3'>
            <span className='size-3 rounded-full' style={{ backgroundColor: label.color ?? '#a1a1aa' }} />
            <span className={`flex-1 ${label.archived_at ? 'text-zinc-500 line-through' : ''}`}>
              {label.name}
              <span className='text-xs text-zinc-600'>
                {' '}
                for {label.applies_to}
                {label.group_id && `, in ${groups.find((group) => group.id === label.group_id)?.name ?? 'a group'}`}
                {label.audience === LabelAudience.admins && ', admins only'}
                {!label.workspace_id && ', organisation-wide'}
              </span>
            </span>
            <Button
              variant='ghost'
              onClick={() => {
                const name = window.prompt('New name', label.name)
                if (name) void handleRenameLabel(label.id, name)
              }}
            >
              Rename
            </Button>
            <Button variant='ghost' onClick={() => void handleArchiveLabel(label.id, !label.archived_at)}>
              {label.archived_at ? 'Restore' : 'Archive'}
            </Button>
          </div>
        ))}
      </Section>
      <Section
        title='Groups'
        description='A group holds related labels. In a pick-one group, a person or room has at most one.'
      >
        {groups.map((group) => (
          <div key={group.id} className='flex items-center gap-3'>
            <span className={`flex-1 ${group.archived_at ? 'text-zinc-500 line-through' : ''}`}>
              {group.name}
              <span className='text-xs text-zinc-600'>
                {' '}
                for {group.applies_to}, {group.selection === LabelSelection.one ? 'pick one' : 'pick any'}
              </span>
            </span>
            <Button variant='ghost' onClick={() => void handleArchiveGroup(group.id, !group.archived_at)}>
              {group.archived_at ? 'Restore' : 'Archive'}
            </Button>
          </div>
        ))}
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
      <Section title='New label'>
        <form className='grid max-w-2xl grid-cols-3 gap-3' onSubmit={handleCreateLabel}>
          <Field label='Name'>
            <Input required {...labelForm.register('name')} />
          </Field>
          <Field label='Labels'>
            <Select {...labelForm.register('appliesTo')}>
              <option value={LabelAppliesTo.people}>People</option>
              <option value={LabelAppliesTo.rooms}>Rooms</option>
            </Select>
          </Field>
          <Field label='Group'>
            <Select {...labelForm.register('groupId')}>
              <option value=''>None</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label='Colour'>
            <Input type='color' {...labelForm.register('color')} />
          </Field>
          <Field label='Who sees it'>
            <Select {...labelForm.register('audience')}>
              <option value={LabelAudience.everyone}>Everyone</option>
              <option value={LabelAudience.admins}>Admins only</option>
            </Select>
          </Field>
          {scopeSelect(labelForm.register('scope'))}
          <Checkbox label='Show beside people’s names' {...labelForm.register('shownBesideName')} />
          <div className='col-span-3'>
            <Button type='submit' variant='primary' busy={busy}>
              Make label
            </Button>
          </div>
        </form>
      </Section>
      <Section title='New group'>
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
          {scopeSelect(groupForm.register('scope'))}
          <div className='col-span-3'>
            <Button type='submit' variant='primary' busy={busy}>
              Make group
            </Button>
          </div>
        </form>
      </Section>
    </>
  )
}

export default LabelsTab
