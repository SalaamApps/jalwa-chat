import { StyleSheet, Text, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

type Props = {
  unread: number
  isMentioned: boolean
  isMarkedUnread: boolean
  isMuted: boolean
}

const Badge = ({ text, isMuted = false }: { text: string; isMuted?: boolean }) => {
  const theme = useTheme()
  return (
    <View style={[styles.badge, { backgroundColor: isMuted ? theme.textMuted : theme.accent }]}>
      <Text style={[styles.badgeText, { color: theme.onAccent }]}>{text}</Text>
    </View>
  )
}

// The unread count, grey while muted, with an @ beside it while an unread message mentions the person
const UnreadBadges = ({ unread, isMentioned, isMarkedUnread, isMuted }: Props) => {
  const theme = useTheme()

  // A room marked unread by hand has no count, so it shows a dot
  if (unread === 0) {
    return isMarkedUnread ? <View style={[styles.dot, { backgroundColor: theme.accent }]} /> : null
  }

  return (
    <View style={styles.row}>
      {isMentioned && <Badge text='@' />}
      <Badge text={unread > 999 ? '999+' : String(unread)} isMuted={isMuted} />
    </View>
  )
}

export default UnreadBadges

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 12, fontWeight: '700' },
  dot: { width: 10, height: 10, borderRadius: 5 },
})
