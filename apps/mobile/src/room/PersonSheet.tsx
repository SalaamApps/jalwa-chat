import { seenCheckOf, type StatusCheck } from '@jalwa/client/memberDevices'
import personFactsOf from '@jalwa/client/personFactsOf'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import { router } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import Avatar from '../components/Avatar.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import usePersonStatus from '../manage/usePersonStatus.ts'
import LabelChips, { type ChipLabel } from '../rooms/LabelChips.tsx'
import useTheme from '../theme/useTheme.ts'

export type Person = {
  userId: string
  name: string
  color: string
  labels: ChipLabel[]
  // None once they have left the room
  member: RoomMemberRow | undefined
}

type Props = {
  person: Person | null
  workspaceId: string
  // Admins who can list the workspace's people see when they last opened Jalwa, and a way to their status
  canSeeStatus: boolean
  onClose: () => void
}

// When a phone of theirs last opened Jalwa, coloured by how long ago, read when the sheet opens
const LastSeen = ({ workspaceId, userId }: { workspaceId: string; userId: string }) => {
  const theme = useTheme()
  const status = usePersonStatus(workspaceId, userId)
  const toneColors = { good: theme.success, warning: theme.warning, bad: theme.danger } satisfies Record<
    StatusCheck['tone'],
    string
  >
  if (!status) return null

  const check = seenCheckOf(status.devices)
  return (
    <Text testID='person-last-seen' style={[styles.line, { color: toneColors[check.tone] }]}>
      {check.detail}
    </Text>
  )
}

/**
 * Someone who wrote in the room, opened from their name or avatar: their title, labels, role and when they joined. Admins
 * also see when they last opened Jalwa; everyone else doesn't, so members can't watch each other.
 */
const PersonSheet = ({ person, workspaceId, canSeeStatus, onClose }: Props) => {
  const theme = useTheme()
  const member = person?.member

  const facts = personFactsOf(member)

  return (
    <Sheet visible={person !== null} onClose={onClose}>
      {person && (
        <View testID='person-sheet' style={styles.header}>
          <Avatar name={person.name} color={person.color} size={56} />
          <Text style={[styles.name, { color: theme.text }]} accessibilityRole='header'>
            {person.name}
          </Text>
          {member?.title && <Text style={[styles.line, { color: theme.textMuted }]}>{member.title}</Text>}
          <LabelChips labels={person.labels} max={6} />
          {facts.map((fact) => (
            <Text key={fact} style={[styles.line, { color: theme.textMuted }]}>
              {fact}
            </Text>
          ))}
          {/* "Never signed in" already says they have no phone */}
          {canSeeStatus && member?.has_signed_in !== 0 && <LastSeen workspaceId={workspaceId} userId={person.userId} />}
        </View>
      )}
      {person && canSeeStatus && (
        <SheetAction
          testID='person-status'
          icon='id-card-outline'
          label='See their status'
          onPress={() => {
            onClose()
            afterSheetCloses(() => {
              router.push({ pathname: '/manage/person/[userId]', params: { userId: person.userId } })
            })
          }}
        />
      )}
    </Sheet>
  )
}

export default PersonSheet

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  name: { fontSize: 20, fontWeight: '600', marginTop: 4 },
  line: { fontSize: 14, textAlign: 'center' },
})
