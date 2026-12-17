import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  count: number
  onCancel: () => void
  onForward: () => void
}

/** In place of the room's header while messages are being picked: how many, and forwarding them together. */
const SelectionBar = ({ count, onCancel, onForward }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 4, borderBottomColor: theme.line, backgroundColor: theme.background },
      ]}
    >
      <Pressable
        testID='selection-cancel'
        accessibilityRole='button'
        accessibilityLabel='Stop selecting'
        hitSlop={8}
        onPress={onCancel}
      >
        <Icon name='close' size={26} color={theme.accent} />
      </Pressable>
      <Text testID='selection-count' style={[styles.count, { color: theme.text }]} accessibilityLiveRegion='polite'>
        {count} selected
      </Text>
      <Pressable
        testID='selection-forward'
        accessibilityRole='button'
        accessibilityLabel={count === 1 ? 'Forward the message' : `Forward ${count} messages`}
        accessibilityState={{ disabled: count === 0 }}
        disabled={count === 0}
        hitSlop={8}
        style={count === 0 && styles.disabled}
        onPress={onForward}
      >
        <Icon name='arrow-redo-outline' size={24} color={theme.accent} />
      </Pressable>
    </View>
  )
}

export default SelectionBar

const styles = StyleSheet.create({
  // As tall as the room's header, so the list doesn't jump
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  count: { flex: 1, fontSize: 17, fontWeight: '600' },
  disabled: { opacity: 0.4 },
})
