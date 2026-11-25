import { StyleSheet, Text, View } from 'react-native'

import Avatar from '../components/Avatar.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // The person's own message, by its seq; null while it is still on its way
  message: { id: string; seq: number | null } | null
  userId: string
  members: { user_id: string; name: string | null }[]
  receipts: { user_id: string; read_seq: number | null }[]
  onClose: () => void
}

// Who has read the person's message, and who hasn't yet, from how far each member has read the room
const MessageInfoSheet = ({ message, userId, members, receipts, onClose }: Props) => {
  const theme = useTheme()
  const others = members.filter((member) => member.user_id !== userId)
  const readSeqOf = new Map(receipts.map((receipt) => [receipt.user_id, receipt.read_seq ?? 0]))
  const seq = message?.seq ?? null
  const readers = seq === null ? [] : others.filter((member) => (readSeqOf.get(member.user_id) ?? 0) >= seq)
  const waiting = others.filter((member) => !readers.includes(member))

  const section = (title: string, people: typeof others, testID: string) =>
    people.length > 0 && (
      <View testID={testID}>
        <Text style={[styles.section, { color: theme.textMuted }]}>{title}</Text>
        {people.map((person) => (
          <View key={person.user_id} style={styles.person}>
            <Avatar name={person.name ?? ''} size={32} />
            <Text style={[styles.name, { color: theme.text }]}>{person.name ?? 'Someone'}</Text>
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
          {section(`Read by ${readers.length}`, readers, 'info-read')}
          {section('Not read yet', waiting, 'info-waiting')}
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
  note: { fontSize: 15, paddingHorizontal: 8 },
})
