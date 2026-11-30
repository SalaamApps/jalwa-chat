import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomKind } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useState } from 'react'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import { formatWhen } from '../components/dateTime.ts'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const ROLES = [
  { id: WorkspaceRole.member, name: 'Member' },
  { id: WorkspaceRole.admin, name: 'Admin' },
]
const STAYS = [
  { id: 'stays', name: 'Stays' },
  { id: 'guest', name: 'Guest until a day' },
]
const HISTORIES = [
  { id: RoomHistory.full, name: 'The whole history' },
  { id: RoomHistory.fromJoining, name: 'From when they join' },
]

/**
 * Invites someone by email, as a member or an admin, or as a guest who leaves on a day, into the rooms and with the
 * people labels chosen. They join when they sign in with that address.
 */
const InviteScreen = () => {
  const router = useRouter()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [email, setEmail] = useState('')
  const [role, setRole] = useState(WorkspaceRole.member)
  const [guestUntil, setGuestUntil] = useState<Date | null>(null)
  const [isPickingDay, setPickingDay] = useState(false)
  const [roomIds, setRoomIds] = useState<string[]>([])
  const [history, setHistory] = useState(RoomHistory.full)
  const [labelIds, setLabelIds] = useState<string[]>([])
  const { run, busy, error } = useAction()

  const handleInvite = () =>
    run(async () => {
      await request(`/workspaces/${workspace.id}/invites`, {
        method: 'POST',
        body: {
          email: email.trim(),
          role,
          memberExpiresAt: guestUntil?.toISOString() ?? null,
          roomIds,
          roomHistory: history,
          labelIds,
        },
      })
      router.back()
    })

  return (
    <FormPage
      testID='invite'
      title='Invite someone'
      lede='They get an email, and join when they sign in with that address.'
    >
      <TextField
        testID='invite-email'
        label='Email'
        value={email}
        keyboardType='email-address'
        autoCapitalize='none'
        autoCorrect={false}
        autoComplete='off'
        onChangeText={setEmail}
      />
      <ChipChoice
        testID='invite-role'
        label='Role'
        options={ROLES}
        selectedIds={[role]}
        onChange={([id]) => {
          setRole(id === WorkspaceRole.admin ? WorkspaceRole.admin : WorkspaceRole.member)
        }}
      />
      <ChipChoice
        testID='invite-stays'
        label={guestUntil ? `A guest until ${formatWhen(guestUntil, new Date())}` : 'How long they stay'}
        options={STAYS}
        selectedIds={[guestUntil ? 'guest' : 'stays']}
        onChange={([id]) => {
          if (id === 'guest') setPickingDay(true)
          else setGuestUntil(null)
        }}
      />
      <ChipChoice
        testID='invite-room'
        label='Rooms'
        options={rooms.map((room) => ({ id: room.room_id, name: room.name }))}
        selectedIds={roomIds}
        isMultiple
        empty='No rooms yet.'
        onChange={setRoomIds}
      />
      {roomIds.length > 0 && (
        <ChipChoice
          testID='invite-history'
          label='The rooms show'
          options={HISTORIES}
          selectedIds={[history]}
          onChange={([id]) => {
            setHistory(id === RoomHistory.fromJoining ? RoomHistory.fromJoining : RoomHistory.full)
          }}
        />
      )}
      {peopleLabels.length > 0 && (
        <ChipChoice
          testID='invite-label'
          label='Labels, which add them to the label’s rooms too'
          options={peopleLabels}
          selectedIds={labelIds}
          isMultiple
          onChange={setLabelIds}
        />
      )}
      <ErrorText message={error} />
      <Button
        testID='invite-send'
        label='Send invite'
        busy={busy}
        disabled={!email.trim()}
        onPress={() => void handleInvite()}
      />
      <DateTimeSheet
        visible={isPickingDay}
        title='A guest until'
        verb='Until'
        onPick={(time) => {
          setGuestUntil(time)
          setPickingDay(false)
        }}
        onClose={() => {
          setPickingDay(false)
        }}
      />
    </FormPage>
  )
}

export default InviteScreen
