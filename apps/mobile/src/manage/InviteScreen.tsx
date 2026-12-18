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
import { formatWhen } from '@jalwa/client/dateTime'
import emailListOf from '@jalwa/client/emailListOf'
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

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Try again.')

// Enough for a class's parents at once, well inside what one admin may send in a day
const INVITES_AT_ONCE_MAX = 50

/**
 * Invites people by email, as members or admins, or as guests who leave on a day, into the rooms and with the people
 * labels chosen. Several addresses can be typed or pasted at once, such as a list copied from an email or a
 * spreadsheet, and each gets the same invite. They join when they sign in with that address.
 */
const InviteScreen = () => {
  const router = useRouter()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [emailText, setEmailText] = useState('')
  const [role, setRole] = useState(WorkspaceRole.member)
  const [guestUntil, setGuestUntil] = useState<Date | null>(null)
  const [isPickingDay, setPickingDay] = useState(false)
  const [roomIds, setRoomIds] = useState<string[]>([])
  const [history, setHistory] = useState(RoomHistory.full)
  const [labelIds, setLabelIds] = useState<string[]>([])
  const { run, fail, busy, error } = useAction()
  const { emails, invalid } = emailListOf(emailText)

  // One at a time, so those that went are known when one is refused, and only the rest stay in the field
  const handleInvite = async () => {
    if (invalid.length > 0) {
      fail(`Check ${invalid.join(', ')}: it isn’t an email address.`)
      return
    }
    if (emails.length > INVITES_AT_ONCE_MAX) {
      fail(`Invite up to ${INVITES_AT_ONCE_MAX} people at once.`)
      return
    }

    await run(async () => {
      const refused: string[] = []
      let firstProblem = ''
      for (const email of emails) {
        try {
          await request(`/workspaces/${workspace.id}/invites`, {
            method: 'POST',
            body: {
              email,
              role,
              memberExpiresAt: guestUntil?.toISOString() ?? null,
              roomIds,
              roomHistory: history,
              labelIds,
            },
          })
        } catch (caught) {
          refused.push(email)
          firstProblem ||= messageOf(caught)
        }
      }
      if (refused.length === 0) {
        router.back()
        return
      }

      setEmailText(refused.join('\n'))
      const sent = emails.length - refused.length
      const sentWords = sent > 0 ? `${sent} sent. ` : ''
      const refusedWords = refused.length === 1 ? refused[0] : `${refused.length} of them`
      throw new Error(`${sentWords}Couldn’t invite ${refusedWords}: ${firstProblem}`)
    })
  }

  return (
    <FormPage
      testID='invite'
      title='Invite people'
      lede='They get an email, and join when they sign in with that address.'
    >
      <TextField
        testID='invite-email'
        label='Emails'
        hint='Type or paste one or more, such as a list copied from an email or a spreadsheet.'
        value={emailText}
        multiline
        keyboardType='email-address'
        autoCapitalize='none'
        autoCorrect={false}
        autoComplete='off'
        onChangeText={setEmailText}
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
        label={emails.length > 1 ? `Send ${emails.length} invites` : 'Send invite'}
        busy={busy}
        disabled={emails.length === 0 && invalid.length === 0}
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
