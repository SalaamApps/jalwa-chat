import readListOf from '@jalwa/client/readListOf'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Avatar from '../components/Avatar.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // The message, by its seq; null while it is still on its way. The person's own, or anyone's for those who may see it
  message: { id: string; seq: number | null; author_user_id: string } | null
  userId: string
  members: { user_id: string; name: string | null; has_signed_in: number | null }[]
  receipts: { user_id: string; read_seq: number | null; received_seq: number | null }[]
  reactions: { user_id: string; emoji: string }[]
  nameOf: (userId: string) => string
  // For an @important message, who has acknowledged it; null for any other
  acknowledgedUserIds: string[] | null
  // Asks someone who hasn't read it for their attention; resolves to whether the backend took it
  onNudge: (userId: string) => Promise<boolean>
  onClose: () => void
}

// Who reacted to a message, who has read it, who has it on their phone but hasn't read it, and who doesn't have it yet,
// from how far each member has read and received the room. People who have never signed in are greyed out on their
// own, since they can't have read it. Its author can nudge anyone who hasn't read it, with a push that buzzes in its own
// way; an admin looking at someone else's message can't, as the nudge comes from the author.
const MessageInfoSheet = ({
  message,
  userId,
  members,
  receipts,
  reactions,
  nameOf,
  acknowledgedUserIds,
  onNudge,
  onClose,
}: Props) => {
  const theme = useTheme()
  // By message, so another message's info starts with nobody nudged
  const [nudged, setNudged] = useState<{ messageId: string; userIds: string[] }>({ messageId: '', userIds: [] })
  const nudgedUserIds = nudged.messageId === message?.id ? nudged.userIds : []

  // Shown as nudged at once, so a second tap can't send another, and taken back if it fails
  const handleNudge = async (personId: string) => {
    if (!message) return
    setNudged(($nudged) => ({
      messageId: message.id,
      userIds: [...($nudged.messageId === message.id ? $nudged.userIds : []), personId],
    }))
    if (await onNudge(personId)) return

    setNudged(($nudged) => ({ ...$nudged, userIds: $nudged.userIds.filter((id) => id !== personId) }))
  }
  const others = members.filter((member) => member.user_id !== message?.author_user_id)
  const isMine = message?.author_user_id === userId
  const seq = message?.seq ?? null
  const { acknowledged, readers, delivered, waiting, neverSignedIn } = readListOf({
    others,
    receipts,
    seq,
    acknowledgedUserIds,
  })

  const section = (title: string, people: typeof others, testID: string, { isGreyed = false, canNudge = false } = {}) =>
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
            {canNudge &&
              (nudgedUserIds.includes(person.user_id) ? (
                <Text style={[styles.nudge, { color: theme.textMuted }]}>Nudged</Text>
              ) : (
                <Pressable
                  testID={`info-nudge-${person.name ?? person.user_id}`}
                  accessibilityRole='button'
                  accessibilityLabel={`Nudge ${person.name ?? 'them'}`}
                  hitSlop={8}
                  onPress={() => void handleNudge(person.user_id)}
                >
                  <Text style={[styles.nudge, { color: theme.accent }]}>Nudge</Text>
                </Pressable>
              ))}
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
          {reactions.length > 0 && (
            <View testID='info-reactions'>
              <Text style={[styles.section, { color: theme.textMuted }]}>{`Reactions, ${reactions.length}`}</Text>
              {reactions.map((reaction) => (
                <View key={reaction.user_id} style={styles.person}>
                  <Avatar name={nameOf(reaction.user_id)} size={32} />
                  <Text style={[styles.name, { color: theme.text }]}>
                    {reaction.user_id === userId ? 'You' : nameOf(reaction.user_id)}
                  </Text>
                  <Text style={styles.emoji}>{reaction.emoji}</Text>
                </View>
              ))}
            </View>
          )}
          {acknowledgedUserIds && section(`Acknowledged by ${acknowledged.length}`, acknowledged, 'info-acknowledged')}
          {section(
            acknowledgedUserIds ? `Read, not acknowledged, ${readers.length}` : `Read by ${readers.length}`,
            readers,
            'info-read',
          )}
          {section('Delivered, not read yet', delivered, 'info-delivered', { canNudge: isMine })}
          {section('Not delivered yet', waiting, 'info-waiting', { canNudge: isMine })}
          {section('Never signed in', neverSignedIn, 'info-never-signed-in', { isGreyed: true })}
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
  name: { flex: 1, fontSize: 16 },
  nudge: { fontSize: 16, fontWeight: '600', paddingVertical: 6 },
  emoji: { fontSize: 22 },
  greyed: { opacity: 0.4 },
  note: { fontSize: 15, paddingHorizontal: 8 },
})
