import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  name: string
  subtitle: string
  // Someone is typing, which the subtitle says in the accent colour
  isTyping?: boolean
  // Whose initials the avatar shows, the room's in a thread; the name's when not given
  avatarName?: string
  onBack?: () => void
}

// Back, then the room's avatar and name, as in WhatsApp. Room details open from here in a later step
const RoomHeader = ({ name, subtitle, isTyping = false, avatarName = name, onBack }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <View
      style={[
        styles.header,
        { paddingTop: insets.top + 4, borderBottomColor: theme.line, backgroundColor: theme.background },
      ]}
    >
      {onBack && (
        <Pressable testID='room-back' accessibilityRole='button' accessibilityLabel='Back' hitSlop={8} onPress={onBack}>
          <Icon name='chevron-back' size={28} color={theme.accent} />
        </Pressable>
      )}
      <Avatar name={avatarName} size={36} />
      <View style={styles.text} accessible accessibilityRole='header'>
        <Text testID='room-title' style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.subtitle, { color: isTyping ? theme.accent : theme.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </View>
  )
}

export default RoomHeader

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: '600' },
  subtitle: { fontSize: 13 },
})
