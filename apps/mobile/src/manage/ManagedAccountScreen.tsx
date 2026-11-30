import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomKind } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useState } from 'react'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import SlipSheet, { type Slip } from './SlipSheet.tsx'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import { afterSheetCloses } from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

/**
 * Makes a managed account, for someone without email such as a child: a name, a username, and the rooms and people
 * labels they start with. The sign-in slip it gives is shown once, to share or print.
 */
const ManagedAccountScreen = () => {
  const router = useRouter()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [roomIds, setRoomIds] = useState<string[]>([])
  const [labelIds, setLabelIds] = useState<string[]>([])
  const [slip, setSlip] = useState<Slip | null>(null)
  const { run, busy, error } = useAction()

  const handleMake = () =>
    run(async () => {
      const result = await request<{ slip: Slip }>(`/workspaces/${workspace.id}/managed-accounts`, {
        method: 'POST',
        body: { name: name.trim(), username: username.trim(), roomIds, labelIds },
      })
      setSlip(result.slip)
    })

  return (
    <FormPage
      testID='managed-account'
      title='Make an account'
      lede='For someone without email, such as a child. They sign in with a username and a password you give them on a slip.'
    >
      <TextField testID='managed-account-name' label='Name' value={name} autoComplete='off' onChangeText={setName} />
      <TextField
        testID='managed-account-username'
        label='Username'
        hint='3 to 32 letters, numbers, dots, dashes and underscores, such as ali.khan.'
        value={username}
        autoCapitalize='none'
        autoCorrect={false}
        autoComplete='off'
        onChangeText={setUsername}
      />
      <ChipChoice
        testID='managed-account-room'
        label='Rooms'
        options={rooms.map((room) => ({ id: room.room_id, name: room.name }))}
        selectedIds={roomIds}
        isMultiple
        empty='No rooms yet.'
        onChange={setRoomIds}
      />
      {peopleLabels.length > 0 && (
        <ChipChoice
          testID='managed-account-label'
          label='Labels, which add them to the label’s rooms too'
          options={peopleLabels}
          selectedIds={labelIds}
          isMultiple
          onChange={setLabelIds}
        />
      )}
      <ErrorText message={error} />
      <Button
        testID='managed-account-make'
        label='Make account'
        busy={busy}
        disabled={!name.trim() || !username.trim()}
        onPress={() => void handleMake()}
      />
      <SlipSheet
        name={name.trim()}
        slip={slip}
        onClose={() => {
          setSlip(null)
          // iOS can't leave the screen while its sheet is still going away
          afterSheetCloses(() => {
            router.back()
          })
        }}
      />
    </FormPage>
  )
}

export default ManagedAccountScreen
