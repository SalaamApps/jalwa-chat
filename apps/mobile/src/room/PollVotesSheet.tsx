import type { PollResults } from '@jalwa/client/pollResults'
import { ScrollView, StyleSheet, Text, View } from 'react-native'

import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  poll: PollResults | null
  userId: string
  nameOf: (userId: string) => string
  onClose: () => void
}

// Who chose each option of a poll, from its votes line, and who a poll asking for votes still waits for; everyone in
// the room can see them
const PollVotesSheet = ({ poll, userId, nameOf, onClose }: Props) => {
  const theme = useTheme()

  return (
    <Sheet visible={poll !== null} onClose={onClose}>
      <Text style={[styles.title, { color: theme.text }]}>{poll?.question}</Text>
      <ScrollView style={styles.list}>
        {poll?.options.map((option) => (
          <View key={option.id} style={styles.option}>
            <Text style={[styles.heading, { color: theme.textMuted }]}>
              {option.text} · {option.votes === 1 ? '1 vote' : `${String(option.votes)} votes`}
            </Text>
            {option.voterIds
              .map((voterId) => (voterId === userId ? 'You' : nameOf(voterId)))
              .sort((first, second) => first.localeCompare(second))
              .map((name, index) => (
                <Text key={`${name}-${String(index)}`} style={[styles.name, { color: theme.text }]}>
                  {name}
                </Text>
              ))}
          </View>
        ))}
        {poll?.asks_votes && poll.waitingUserIds.length > 0 ? (
          <View testID='poll-not-voted' style={styles.option}>
            <Text style={[styles.heading, { color: theme.textMuted }]}>
              Not voted yet · {String(poll.waitingUserIds.length)}
            </Text>
            {poll.waitingUserIds
              .map((waitingId) => (waitingId === userId ? 'You' : nameOf(waitingId)))
              .sort((first, second) => first.localeCompare(second))
              .map((name, index) => (
                <Text key={`${name}-${String(index)}`} style={[styles.name, { color: theme.text }]}>
                  {name}
                </Text>
              ))}
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  )
}

export default PollVotesSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 6 },
  list: { maxHeight: 480 },
  option: { paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  heading: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase' },
  name: { fontSize: 16 },
})
