import { StyleSheet, Text, View } from 'react-native'

import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  reactions: { user_id: string; emoji: string }[]
  userId: string
  nameOf: (userId: string) => string
  visible: boolean
  onClose: () => void
}

// Who reacted to a message, and with what, from holding a reaction
const ReactionsSheet = ({ reactions, userId, nameOf, visible, onClose }: Props) => {
  const theme = useTheme()

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={[styles.title, { color: theme.text }]}>Reactions</Text>
      {reactions.map((reaction) => (
        <View key={reaction.user_id} style={styles.row}>
          <Text style={styles.emoji}>{reaction.emoji}</Text>
          <Text style={[styles.name, { color: theme.text }]}>
            {reaction.user_id === userId ? 'You' : nameOf(reaction.user_id)}
          </Text>
        </View>
      ))}
    </Sheet>
  )
}

export default ReactionsSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 8 },
  emoji: { fontSize: 22 },
  name: { fontSize: 16 },
})
