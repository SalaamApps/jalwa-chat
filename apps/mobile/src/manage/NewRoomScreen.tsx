import { nextLabelIdsOf } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useActor from '@jalwa/hooks/useActor'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import can from '@jalwa/shared/permissions/can'
import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Text } from 'react-native'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import useIsWaitOver from './useIsWaitOver.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const AUDIENCES = [
  { id: RoomAudience.selected, name: 'People you add' },
  { id: RoomAudience.workspace, name: 'Everyone in the workspace' },
]
const POSTERS = [
  { id: RoomPostPermission.everyone, name: 'Everyone in it' },
  { id: RoomPostPermission.admins, name: 'Room admins only' },
]
// People found by name show this many at a time, so a big workspace stays a short list
const PEOPLE_SHOWN = 8

/**
 * A new room in the workspace: its name and description, who is in it, who can post and its labels. People join one by
 * one or by a label for people. It opens once it reaches the phone, where Room details changes the rest.
 */
const NewRoomScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { request, session } = useSession()
  const actor = useActor(session?.userId ?? '')
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id })
  const { roomLabels, peopleLabels, groups } = useLabels({
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  })
  const { namesById } = usePeopleNames(workspace.id)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [audience, setAudience] = useState(RoomAudience.selected)
  const [postPermission, setPostPermission] = useState(RoomPostPermission.everyone)
  const [labelIds, setLabelIds] = useState<string[]>([])
  const [personLabelIds, setPersonLabelIds] = useState<string[]>([])
  const [memberUserIds, setMemberUserIds] = useState<string[]>([])
  const [personQuery, setPersonQuery] = useState('')
  const [createdRoomId, setCreatedRoomId] = useState<string | null>(null)
  const { run, busy, error } = useAction()
  const isWaitOver = useIsWaitOver(createdRoomId)
  const hasSynced = createdRoomId !== null && rooms.some((room) => room.room_id === createdRoomId)

  // Opened only once it's on the phone, as the room screen shows a room the phone holds
  useEffect(() => {
    if (hasSynced) router.replace({ pathname: '/room/[roomId]', params: { roomId: createdRoomId } })
  }, [hasSynced, createdRoomId, router])

  // The people picked, then those whose name matches what's typed
  const peopleShown = useMemo(() => {
    const query = personQuery.trim().toLocaleLowerCase()
    const picked = memberUserIds.map((id) => ({ id, name: namesById.get(id) ?? 'Someone' }))
    const found = query
      ? [...namesById]
          .filter(([id, personName]) => !memberUserIds.includes(id) && personName.toLocaleLowerCase().includes(query))
          .sort(([, a], [, b]) => a.localeCompare(b))
          .slice(0, PEOPLE_SHOWN)
          .map(([id, personName]) => ({ id, name: personName }))
      : []
    return [...picked, ...found]
  }, [personQuery, memberUserIds, namesById])
  const isSelected = audience === RoomAudience.selected
  // A manager adds only people they can see, so not everyone, nor everyone with a label
  const audiences = reachesWholeWorkspace(actor, workspace.id) ? AUDIENCES : AUDIENCES.slice(0, 1)
  const canBringInByLabel =
    reachesWholeWorkspace(actor, workspace.id) &&
    can(actor, 'label.manage', {
      type: 'workspace',
      organisationId: workspace.organisationId,
      workspaceId: workspace.id,
    })

  const handleCreate = () =>
    run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/rooms`, {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim() || null,
          audience,
          postPermission,
          labelIds,
          memberUserIds: isSelected ? memberUserIds : [],
          personLabelIds: isSelected ? personLabelIds : [],
        },
      })
      setCreatedRoomId(room.id)
    })

  return (
    <FormPage
      testID='new-room'
      title='New room'
      lede={`A room in ${workspace.name}. You are its admin, and can change all of this later in Room details.`}
    >
      <TextField testID='new-room-name' label='Name' value={name} onChangeText={setName} />
      <TextField label='Description' value={description} multiline onChangeText={setDescription} />
      <ChipChoice
        testID='new-room-audience'
        label='Who is in it'
        options={audiences}
        selectedIds={[audience]}
        onChange={([id]) => {
          setAudience(id === RoomAudience.workspace ? RoomAudience.workspace : RoomAudience.selected)
        }}
      />
      {isSelected && canBringInByLabel && peopleLabels.length > 0 && (
        <ChipChoice
          testID='new-room-person-labels'
          label='Bring in everyone with'
          options={peopleLabels}
          selectedIds={personLabelIds}
          isMultiple
          onChange={setPersonLabelIds}
        />
      )}
      {isSelected && (
        <>
          <TextField
            testID='new-room-find-people'
            label='Add people'
            value={personQuery}
            onChangeText={setPersonQuery}
          />
          <ChipChoice
            testID='new-room-people'
            label={memberUserIds.length > 0 ? `${String(memberUserIds.length)} added` : 'Type a name to find someone'}
            options={peopleShown}
            selectedIds={memberUserIds}
            isMultiple
            onChange={setMemberUserIds}
          />
        </>
      )}
      <ChipChoice
        testID='new-room-posters'
        label='Who can post'
        options={POSTERS}
        selectedIds={[postPermission]}
        onChange={([id]) => {
          setPostPermission(id === RoomPostPermission.admins ? RoomPostPermission.admins : RoomPostPermission.everyone)
        }}
      />
      {roomLabels.length > 0 && (
        <ChipChoice
          testID='new-room-labels'
          label='Room labels'
          options={roomLabels}
          selectedIds={labelIds}
          isMultiple
          onChange={(next) => {
            // Another from a group that takes one replaces the one it had
            const labelId = roomLabels.find((label) => next.includes(label.id) !== labelIds.includes(label.id))?.id
            if (!labelId) return
            setLabelIds(
              nextLabelIdsOf(labelIds, { labelId, isOn: next.includes(labelId) }, { labels: roomLabels, groups }),
            )
          }}
        />
      )}
      <ErrorText message={error} />
      {isWaitOver && !hasSynced ? (
        <>
          <Text style={{ color: theme.textMuted }}>
            The room is made. It shows in your rooms once your phone is back online.
          </Text>
          <Button testID='new-room-done' label='Done' onPress={router.back} />
        </>
      ) : (
        <Button
          testID='new-room-create'
          label={createdRoomId ? 'Opening the room…' : 'Create room'}
          busy={busy || createdRoomId !== null}
          disabled={!name.trim()}
          onPress={() => void handleCreate()}
        />
      )}
    </FormPage>
  )
}

export default NewRoomScreen
