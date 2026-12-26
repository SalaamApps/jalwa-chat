import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomHistory, RoomKind } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import ChipChoice from './ChipChoice.tsx'
import FormPage from './FormPage.tsx'
import ApiError from '../api/ApiError.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import { formatWhen } from '@jalwa/client/dateTime'
import emailListOf from '@jalwa/client/emailListOf'
import { GUEST_DAY_CHOICES, guestDaysWordsOf, guestEndOf } from '@jalwa/client/guestDays'
import { emailListProblemOf, inviteEach, refusalWordsOf } from '@jalwa/client/inviteEach'
import { givableRolesOf } from '@jalwa/client/rolesToGive'
import useActor from '@jalwa/hooks/useActor'
import ErrorText from '../components/ErrorText.tsx'
import TextField from '../components/TextField.tsx'
import useWorkspaceRoles from './useWorkspaceRoles.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const STAYS = [
  { id: 'stays', name: 'Stays' },
  ...GUEST_DAY_CHOICES.map((days) => ({ id: String(days), name: guestDaysWordsOf(days) })),
  { id: 'another', name: 'Another day' },
]
const HISTORIES = [
  { id: RoomHistory.full, name: 'The whole history' },
  { id: RoomHistory.fromJoining, name: 'From when they join' },
]

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Try again.')

/**
 * Invites people by email, with a role the admin's own role holds everything of, or as guests who leave on a day, into the rooms and with the people
 * labels chosen. Several addresses can be typed or pasted at once, such as a list copied from an email or a
 * spreadsheet, and each gets the same invite. They join when they sign in with that address.
 */
const InviteScreen = () => {
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const roles = useWorkspaceRoles(workspace.id)
  const givable = roles ? givableRolesOf(actor, workspace.id, roles) : []
  // A standard user's when the admin may give it, as the backend gives one without a role
  const defaultRoleId = (givable.find((role) => role.built_in === 'member') ?? givable[0])?.id ?? ''
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [emailText, setEmailText] = useState('')
  // Empty for the default one
  const [roleId, setRoleId] = useState('')
  const [guestUntil, setGuestUntil] = useState<Date | null>(null)
  const [stay, setStay] = useState('stays')
  const [isPickingDay, setPickingDay] = useState(false)
  const [roomIds, setRoomIds] = useState<string[]>([])
  const [history, setHistory] = useState(RoomHistory.full)
  const [labelIds, setLabelIds] = useState<string[]>([])
  const { run, fail, busy, error } = useAction()
  const { emails, invalid } = emailListOf(emailText)

  const isGone = useRef(false)
  useEffect(
    () => () => {
      isGone.current = true
    },
    [],
  )

  const handleInvite = async () => {
    const problem = emailListProblemOf({ emails, invalid })
    if (problem) {
      fail(problem)
      return
    }

    await run(async () => {
      const send = async (email: string) => {
        await request(`/workspaces/${workspace.id}/invites`, {
          method: 'POST',
          body: {
            email,
            ...((roleId || defaultRoleId) && { roleId: roleId || defaultRoleId }),
            memberExpiresAt: guestUntil?.toISOString() ?? null,
            roomIds,
            roomHistory: history,
            labelIds,
          },
        })
      }
      const result = await inviteEach(emails, send, {
        // Too many invites today: every address would be refused, and the button counts down instead
        isStopping: (error) => error instanceof ApiError && error.retryAfterSeconds !== null,
        isCancelled: () => isGone.current,
      })
      if (isGone.current) return
      if (result.refused.length === 0) {
        router.back()
        return
      }

      setEmailText(result.refused.join('\n'))
      if (result.stopError instanceof ApiError) throw result.stopError
      throw new Error(refusalWordsOf(result, messageOf(result.firstError)))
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
      {givable.length > 1 && (
        <ChipChoice
          testID='invite-role'
          label='Role'
          options={givable}
          selectedIds={[roleId || defaultRoleId]}
          onChange={([id]) => {
            setRoleId(id ?? '')
          }}
        />
      )}
      <ChipChoice
        testID='invite-stays'
        label={guestUntil ? `A guest, leaving ${formatWhen(guestUntil, new Date())}` : 'How long they stay'}
        options={STAYS}
        selectedIds={[stay]}
        onChange={([id]) => {
          if (!id || id === 'another') {
            setPickingDay(id === 'another')
            return
          }

          setStay(id)
          setGuestUntil(id === 'stays' ? null : guestEndOf(Number(id), new Date()))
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
        disabled={!emailText.trim()}
        onPress={() => void handleInvite()}
      />
      <DateTimeSheet
        visible={isPickingDay}
        title='A guest until'
        verb='Until'
        onPick={(time) => {
          setStay('another')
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
