import { Pressable, StyleSheet, Text } from 'react-native'

import Icon, { type IconName } from './Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  testID?: string
  icon: IconName
  label: string
  destructive?: boolean
  onPress: () => void
}

const SheetAction = ({ testID, icon, label, destructive = false, onPress }: Props) => {
  const theme = useTheme()
  const color = destructive ? theme.danger : theme.text

  return (
    <Pressable
      testID={testID}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.pressed }]}
      accessibilityRole='button'
      onPress={onPress}
    >
      <Icon name={icon} size={22} color={color} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  )
}

export default SheetAction

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  label: { fontSize: 16 },
})
