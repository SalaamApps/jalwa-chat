import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import { LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert } from 'react-native'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import { APPLIES_TO_OPTIONS, EVERY_WORKSPACE, SCOPE_OPTIONS } from '@jalwa/client/labelSettings'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import SheetAction from '../components/SheetAction.tsx'
import TextField from '../components/TextField.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const SELECTIONS = [
  { id: LabelSelection.many, name: 'Any number' },
  { id: LabelSelection.one, name: 'One at most' },
]

type Props = {
  // Null for a new one
  group: LabelGroupRow | null
  // A group with none, archived ones included, can be deleted
  hasLabels: boolean
}

const LabelGroupForm = ({ group, hasLabels }: Props) => {
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const [name, setName] = useState(group?.name ?? '')
  const [appliesTo, setAppliesTo] = useState(group?.applies_to ?? LabelAppliesTo.rooms)
  const [selection, setSelection] = useState(group?.selection ?? LabelSelection.many)
  const [workspaceId, setWorkspaceId] = useState<string | null>(workspace.id)
  const { run, busy, error } = useAction()

  // Each action is done with the group, so the screen closes after it
  const send = (path: string, options: { method: 'POST' | 'PATCH' | 'DELETE'; body?: unknown }) =>
    run(async () => {
      await request(path, options)
      router.back()
    })

  const handleSave = () =>
    group
      ? send(`/labels/groups/${group.id}`, { method: 'PATCH', body: { name: name.trim(), selection } })
      : send('/labels/groups', {
          method: 'POST',
          body: { name: name.trim(), selection, appliesTo, organisationId: workspace.organisationId, workspaceId },
        })

  const handleDelete = () => {
    Alert.alert(`Delete ${group?.name}?`, 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete group',
        style: 'destructive',
        onPress: () => void send(`/labels/groups/${group?.id}`, { method: 'DELETE' }),
      },
    ])
  }

  return (
    <>
      <TextField testID='label-group-name' label='Name' value={name} onChangeText={setName} />
      {!group && (
        <ChipChoice
          testID='label-group-for'
          label='For labels on'
          options={APPLIES_TO_OPTIONS}
          selectedIds={[appliesTo]}
          onChange={([id]) => {
            setAppliesTo(id === LabelAppliesTo.people ? LabelAppliesTo.people : LabelAppliesTo.rooms)
          }}
        />
      )}
      <ChipChoice
        testID='label-group-selection'
        label={appliesTo === LabelAppliesTo.people ? 'Labels each person can have' : 'Labels each room can have'}
        options={SELECTIONS}
        selectedIds={[selection]}
        onChange={([id]) => {
          setSelection(id === LabelSelection.one ? LabelSelection.one : LabelSelection.many)
        }}
      />
      {!group &&
        can(actor, 'label.manage_organisation', { type: 'organisation', organisationId: workspace.organisationId }) && (
          <ChipChoice
            testID='label-group-scope'
            label='Used in'
            options={SCOPE_OPTIONS}
            selectedIds={[workspaceId ? 'workspace' : EVERY_WORKSPACE]}
            onChange={([id]) => {
              setWorkspaceId(id === EVERY_WORKSPACE ? null : workspace.id)
            }}
          />
        )}
      <ErrorText message={error} />
      <Button
        testID='label-group-save'
        label={group ? 'Save' : 'Create group'}
        busy={busy}
        disabled={!name.trim()}
        onPress={() => void handleSave()}
      />
      {group && (
        <SheetAction
          testID='label-group-archive'
          icon='archive-outline'
          label={group.archived_at ? 'Restore' : 'Archive'}
          onPress={() =>
            void send(`/labels/groups/${group.id}`, { method: 'PATCH', body: { archived: !group.archived_at } })
          }
        />
      )}
      {group && !hasLabels && (
        <SheetAction
          testID='label-group-delete'
          icon='trash-outline'
          label='Delete'
          destructive
          onPress={handleDelete}
        />
      )}
    </>
  )
}

const ledeOf = (group: LabelGroupRow | null) => {
  if (!group) return 'A group holds labels that belong together, such as the teams in a club.'
  if (group.archived_at) return 'This group is archived. Restore it to add labels to it again.'
  return 'Archive a group to keep its labels as they are and add no new ones to it.'
}

/**
 * Makes a label group, or changes one: its name and how many of its labels each person or room can have. Archived, its
 * labels stay as they are, but it takes no new ones.
 */
const LabelGroupScreen = () => {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>()
  const { workspace } = useWorkspace()
  const { groups, labels, isLoading } = useLabels({
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  })
  const group = groups.find(($group) => $group.id === groupId) ?? null

  // Its form starts from the group, so it waits for it
  if (groupId && !group) {
    return (
      <FormPage testID='label-group' title='Edit group' lede={isLoading ? 'Loading…' : 'This group is gone.'}>
        {null}
      </FormPage>
    )
  }

  return (
    <FormPage testID='label-group' title={group ? 'Edit group' : 'New group'} lede={ledeOf(group)}>
      <LabelGroupForm
        key={group?.id}
        group={group}
        hasLabels={labels.some((label) => group !== null && label.group_id === group.id)}
      />
    </FormPage>
  )
}

export default LabelGroupScreen
