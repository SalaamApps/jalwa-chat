import { Pressable, StyleSheet, Text } from 'react-native'

import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  testID: string
  label: string
  // A filter that is on, which a tap takes off, or one offered, which a tap puts on
  kind: 'on' | 'offered'
  onPress: () => void
}

const SearchChip = ({ testID, label, kind, onPress }: Props) => {
  const theme = useTheme()
  const isOn = kind === 'on'
  const color = isOn ? theme.background : theme.text

  return (
    <Pressable
      testID={testID}
      style={[
        styles.chip,
        isOn ? { borderColor: theme.text, backgroundColor: theme.text } : { borderColor: theme.textMuted },
        !isOn && styles.offered,
      ]}
      accessibilityRole='button'
      accessibilityLabel={isOn ? `Remove ${label}` : `Filter by ${label}`}
      onPress={onPress}
    >
      {!isOn && <Icon name='add' size={14} color={color} />}
      <Text style={[styles.text, { color }]} numberOfLines={1}>
        {label}
      </Text>
      {isOn && <Icon name='close' size={12} color={color} />}
    </Pressable>
  )
}

export default SearchChip

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: 260,
  },
  offered: { borderStyle: 'dashed' },
  text: { fontSize: 14, fontWeight: '500', flexShrink: 1 },
})
