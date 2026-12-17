import readListOf from '@jalwa/client/readListOf'
import { StyleSheet, Text, View } from 'react-native'

import Avatar from '../components/Avatar.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // The person's own message, by its seq; null while it is still on its way
  message: { id: string; seq: number | null } | null
  userId: string
  members: { user_id: string; name: string | null; has_signed_in: number | null }[]
  receipts: { user_id: string; read_seq: number | null; received_seq: number | null }[]
  // For an @important message, who has acknowledged it; null for any other
  acknowledgedUserIds: string[] | null
  onClose: () => void
}

// Who has read the person's message, who has it on their phone but hasn't read it, and who doesn't have it yet, from how
// far each member has read and received the room. People who have never signed in are greyed out on their own, since
// they can't have read it.
const MessageInfoSheet = ({ message, userId, members, receipts, acknowledgedUserIds, onClose }: Props) => {
  const theme = useTheme()
  const others = members.filter((member) => member.user_id !== userId)
  const seq = message?.seq ?? null
  const { acknowledged, readers, delivered, waiting, neverSignedIn } = readListOf({
    others,
    receipts,
    seq,
    acknowledgedUserIds,
  })

  const section = (title: string, people: typeof others, testID: string, isGreyed = false) =>
    people.length > 0 && (
      <View testID={testID}>
        <Text style={[styles.section, { color: theme.textMuted }]}>{title}</Text>
        {people.map((person) => (
          <View key={person.user_id} style={styles.person}>
            <View style={isGreyed && styles.greyed}>
              <Avatar name={person.name ?? ''} size={32} />
            </View>
            <Text style={[styles.name, { color: isGreyed ? theme.textMuted : theme.text }]}>
              {person.name ?? 'Someone'}
            </Text>
          </View>
        ))}
      </View>
    )

  return (
    <Sheet visible={message !== null} onClose={onClose}>
      <Text style={[styles.title, { color: theme.text }]}>Message info</Text>
      {seq === null ? (
        <Text style={[styles.note, { color: theme.textMuted }]}>Still sending. Nobody has it yet.</Text>
      ) : (
        <>
          {acknowledgedUserIds && section(`Acknowledged by ${acknowledged.length}`, acknowledged, 'info-acknowledged')}
          {section(
            acknowledgedUserIds ? `Read, not acknowledged, ${readers.length}` : `Read by ${readers.length}`,
            readers,
            'info-read',
          )}
          {section('Delivered, not read yet', delivered, 'info-delivered')}
          {section('Not delivered yet', waiting, 'info-waiting')}
          {section('Never signed in', neverSignedIn, 'info-never-signed-in', true)}
        </>
      )}
    </Sheet>
  )
}

export default MessageInfoSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingTop: 6 },
  section: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', paddingHorizontal: 8, paddingTop: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 6 },
  name: { fontSize: 16 },
  greyed: { opacity: 0.4 },
  note: { fontSize: 15, paddingHorizontal: 8 },
})
