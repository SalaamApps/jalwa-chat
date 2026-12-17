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
  // Opens the room's details, from its avatar and name; none in a thread
  onOpenDetails?: () => void
  // Searches the room; none in a thread
  onSearch?: () => void
}

// Back, then the room's avatar and name, as in WhatsApp, which open its details, and its search
const RoomHeader = ({
  name,
  subtitle,
  isTyping = false,
  avatarName = name,
  onBack,
  onOpenDetails,
  onSearch,
}: Props) => {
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
      <Pressable
        testID='room-details'
        style={styles.identity}
        disabled={!onOpenDetails}
        accessibilityRole={onOpenDetails ? 'button' : 'header'}
        accessibilityHint={onOpenDetails ? 'Opens the room’s details' : undefined}
        onPress={onOpenDetails}
      >
        <Avatar name={avatarName} size={36} />
        <View style={styles.text}>
          {/* Two lines, as a long name such as a class and its year is told apart by its end */}
          <Text testID='room-title' style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {name}
          </Text>
          <Text style={[styles.subtitle, { color: isTyping ? theme.accent : theme.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </Pressable>
      {onSearch && (
        <Pressable
          testID='room-search'
          accessibilityRole='button'
          accessibilityLabel='Search this room'
          hitSlop={12}
          onPress={onSearch}
        >
          <Icon name='search' size={22} color={theme.accent} />
        </Pressable>
      )}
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
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: '600' },
  subtitle: { fontSize: 13 },
})
