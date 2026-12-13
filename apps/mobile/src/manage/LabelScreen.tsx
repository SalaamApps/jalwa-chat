import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert } from 'react-native'

import ChipChoice from './ChipChoice.tsx'
import ColorChoice from './ColorChoice.tsx'
import FormPage from './FormPage.tsx'
import {
  APPLIES_TO_OPTIONS,
  changedOf,
  EVERY_WORKSPACE,
  groupsForLabel,
  LABEL_COLORS,
  SCOPE_OPTIONS,
} from '@jalwa/client/labelSettings'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import SheetAction from '../components/SheetAction.tsx'
import TextField from '../components/TextField.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const NO_GROUP = 'none'
const AUDIENCES = [
  { id: LabelAudience.everyone, name: 'Everyone' },
  { id: LabelAudience.admins, name: 'Admins only' },
]
const BESIDE_NAME = [
  { id: 'shown', name: 'Shown' },
  { id: 'hidden', name: 'Not shown' },
]

// As GET /labels/:id gives it. Whether it shows beside names never syncs, so the form starts from the server's
type SavedLabel = LabelRow & { shown_beside_name: boolean | null }

type Props = {
  // Null for a new one
  label: SavedLabel | null
  groups: LabelGroupRow[]
}

const LabelForm = ({ label, groups }: Props) => {
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const [name, setName] = useState(label?.name ?? '')
  const [appliesTo, setAppliesTo] = useState(label?.applies_to ?? LabelAppliesTo.people)
  const [workspaceId, setWorkspaceId] = useState(label ? label.workspace_id : workspace.id)
  const [groupId, setGroupId] = useState(label?.group_id ?? null)
  const [color, setColor] = useState(label ? label.color : (LABEL_COLORS[0]?.value ?? null))
  const [audience, setAudience] = useState(label?.audience ?? LabelAudience.everyone)
  const [isBesideName, setBesideName] = useState(label?.shown_beside_name ?? true)
  const { run, busy, error } = useAction()
  const isForPeople = appliesTo === LabelAppliesTo.people
  const groupOptions = groupsForLabel(groups, { appliesTo, workspaceId, groupId: label?.group_id ?? null })
  const canManageOrganisation = can(actor, 'label.manage_organisation', {
    type: 'organisation',
    organisationId: workspace.organisationId,
  })

  const handleSave = () =>
    run(async () => {
      const values = {
        name: name.trim(),
        groupId,
        color,
        audience,
        ...(isForPeople && { shownBesideName: isBesideName }),
      }
      if (label) {
        const saved = {
          name: label.name,
          groupId: label.group_id,
          color: label.color,
          audience: label.audience,
          shownBesideName: label.shown_beside_name ?? undefined,
        }
        await request(`/labels/${label.id}`, { method: 'PATCH', body: changedOf(saved, values) })
      } else {
        await request('/labels', {
          method: 'POST',
          body: { ...values, appliesTo, organisationId: workspace.organisationId, workspaceId },
        })
      }
      router.back()
    })

  const setArchived = (archived: boolean) =>
    run(async () => {
      await request(`/labels/${label?.id}`, { method: 'PATCH', body: { archived } })
      router.back()
    })

  const handleArchive = () => {
    Alert.alert(
      `Archive ${label?.name}?`,
      isForPeople
        ? 'It stops showing, and nobody else can be given it. Everyone stays in the rooms it added them to. You can restore it later.'
        : 'It stops showing, and can’t be put on more rooms. You can restore it later.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Archive label', onPress: () => void setArchived(true) },
      ],
    )
  }

  // The backend refuses a label still in use, and says why
  const handleDelete = () => {
    Alert.alert(`Delete ${label?.name}?`, 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete label',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await request(`/labels/${label?.id}`, { method: 'DELETE' })
            router.back()
          }),
      },
    ])
  }

  return (
    <>
      <TextField testID='label-name' label='Name' value={name} onChangeText={setName} />
      {!label && (
        <ChipChoice
          testID='label-for'
          label='For'
          options={APPLIES_TO_OPTIONS}
          selectedIds={[appliesTo]}
          onChange={([id]) => {
            setAppliesTo(id === LabelAppliesTo.rooms ? LabelAppliesTo.rooms : LabelAppliesTo.people)
            setGroupId(null)
          }}
        />
      )}
      {!label && canManageOrganisation && (
        <ChipChoice
          testID='label-scope'
          label='Used in'
          options={SCOPE_OPTIONS}
          selectedIds={[workspaceId ? 'workspace' : EVERY_WORKSPACE]}
          onChange={([id]) => {
            setWorkspaceId(id === EVERY_WORKSPACE ? null : workspace.id)
            setGroupId(null)
          }}
        />
      )}
      {groupOptions.length > 0 && (
        <ChipChoice
          testID='label-group'
          label='Group'
          options={[{ id: NO_GROUP, name: 'No group' }, ...groupOptions]}
          selectedIds={[groupId ?? NO_GROUP]}
          onChange={([id]) => {
            setGroupId(id === NO_GROUP ? null : (id ?? null))
          }}
        />
      )}
      <ColorChoice value={color} onChange={setColor} />
      <ChipChoice
        testID='label-audience'
        label='Who can see it'
        options={AUDIENCES}
        selectedIds={[audience]}
        onChange={([id]) => {
          setAudience(id === LabelAudience.admins ? LabelAudience.admins : LabelAudience.everyone)
        }}
      />
      {isForPeople && audience === LabelAudience.everyone && (
        <ChipChoice
          testID='label-beside-name'
          label='Beside people’s names in rooms'
          options={BESIDE_NAME}
          selectedIds={[isBesideName ? 'shown' : 'hidden']}
          onChange={([id]) => {
            setBesideName(id === 'shown')
          }}
        />
      )}
      <ErrorText message={error} />
      <Button
        testID='label-save'
        label={label ? 'Save' : 'Create label'}
        busy={busy}
        disabled={!name.trim()}
        onPress={() => void handleSave()}
      />
      {label && (
        <>
          {label.archived_at ? (
            <SheetAction
              testID='label-restore'
              icon='archive-outline'
              label='Restore'
              onPress={() => void setArchived(false)}
            />
          ) : (
            <SheetAction testID='label-archive' icon='archive-outline' label='Archive' onPress={handleArchive} />
          )}
          <SheetAction testID='label-delete' icon='trash-outline' label='Delete' destructive onPress={handleDelete} />
        </>
      )}
    </>
  )
}

/**
 * Makes a label, or changes one: its name, colour, group, who sees it and whether it shows beside people's names. What
 * it is for and where it is used are set once. One in use is archived rather than deleted.
 */
const LabelScreen = () => {
  const { labelId } = useLocalSearchParams<{ labelId?: string }>()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { groups } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [label, setLabel] = useState<SavedLabel | null>(null)
  const { run, busy, error } = useAction()

  const load = useCallback(
    () =>
      run(async () => {
        const read = await request<{ label: SavedLabel }>(`/labels/${labelId}`)
        setLabel(read.label)
      }),
    [run, request, labelId],
  )

  useEffect(() => {
    if (labelId) void load()
  }, [labelId, load])

  if (!labelId) {
    return (
      <FormPage
        testID='label'
        title='New label'
        lede='Put a label on rooms to sort them, or on people to show who they are and add them to rooms together.'
      >
        <LabelForm label={null} groups={groups} />
      </FormPage>
    )
  }

  if (!label) {
    return (
      <FormPage testID='label' title='Label' lede={error ? '' : 'Loading…'}>
        <ErrorText message={error} />
        {error && <Button label='Try again' variant='plain' busy={busy} onPress={() => void load()} />}
      </FormPage>
    )
  }

  const things = label.applies_to === LabelAppliesTo.people ? 'people' : 'rooms'
  return (
    <FormPage
      testID='label'
      title='Edit label'
      lede={`For ${things} in ${label.workspace_id ? workspace.name : 'every workspace'}.${label.archived_at ? ' It’s archived.' : ''}`}
    >
      <LabelForm label={label} groups={groups} />
    </FormPage>
  )
}

export default LabelScreen
