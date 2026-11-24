import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'

import useTheme from '../theme/useTheme.ts'

type Props = {
  testID?: string
  label: string
  variant?: 'primary' | 'plain'
  busy?: boolean
  disabled?: boolean
  onPress: () => void
}

// A full-width filled button, or a plain one in the accent colour for second choices
const Button = ({ testID, label, variant = 'primary', busy = false, disabled = false, onPress }: Props) => {
  const theme = useTheme()
  const isPrimary = variant === 'primary'
  const color = isPrimary ? theme.onAccent : theme.accent

  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        isPrimary && { backgroundColor: theme.accent },
        (pressed || disabled) && styles.dimmed,
      ]}
      onPress={onPress}
    >
      {busy ? <ActivityIndicator color={color} /> : <Text style={[styles.label, { color }]}>{label}</Text>}
    </Pressable>
  )
}

export default Button

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  label: { fontSize: 17, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
})
