import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text } from 'react-native'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const SYNC_WAIT_MS = 10 * 1000 // 10 secs

const AUDIENCES = [
  { id: RoomAudience.selected, name: 'People you add' },
  { id: RoomAudience.workspace, name: 'Everyone in the workspace' },
]
const POSTERS = [
  { id: RoomPostPermission.everyone, name: 'Everyone in it' },
  { id: RoomPostPermission.admins, name: 'Room admins only' },
]

/**
 * A new room in the workspace: its name and description, who is in it and who can post. It opens once it reaches the
 * phone, where Room details adds people and labels.
 */
const NewRoomScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id })
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [audience, setAudience] = useState(RoomAudience.selected)
  const [postPermission, setPostPermission] = useState(RoomPostPermission.everyone)
  const [createdRoomId, setCreatedRoomId] = useState<string | null>(null)
  const { run, busy, error } = useAction()
  // Offline, the room is made but can't reach the phone yet, so the screen stops waiting after a while
  const [isWaitOver, setWaitOver] = useState(false)
  const hasSynced = createdRoomId !== null && rooms.some((room) => room.room_id === createdRoomId)

  // Opened only once it's on the phone, as the room screen shows a room the phone holds
  useEffect(() => {
    if (hasSynced) router.replace({ pathname: '/room/[roomId]', params: { roomId: createdRoomId } })
  }, [hasSynced, createdRoomId, router])

  useEffect(() => {
    if (!createdRoomId) return
    const timer = setTimeout(() => {
      setWaitOver(true)
    }, SYNC_WAIT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [createdRoomId])

  const handleCreate = () =>
    run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/rooms`, {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() || null, audience, postPermission },
      })
      setCreatedRoomId(room.id)
    })

  return (
    <FormPage
      testID='new-room'
      title='New room'
      lede={`A room in ${workspace.name}. You can add people and labels once it’s made.`}
    >
      <TextField testID='new-room-name' label='Name' value={name} onChangeText={setName} />
      <TextField label='Description' value={description} multiline onChangeText={setDescription} />
      <ChipChoice
        testID='new-room-audience'
        label='Who is in it'
        options={AUDIENCES}
        selectedIds={[audience]}
        onChange={([id]) => {
          setAudience(id === RoomAudience.workspace ? RoomAudience.workspace : RoomAudience.selected)
        }}
      />
      <ChipChoice
        testID='new-room-posters'
        label='Who can post'
        options={POSTERS}
        selectedIds={[postPermission]}
        onChange={([id]) => {
          setPostPermission(id === RoomPostPermission.admins ? RoomPostPermission.admins : RoomPostPermission.everyone)
        }}
      />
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
