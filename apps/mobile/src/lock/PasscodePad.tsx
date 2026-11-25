import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { Biometrics } from './biometrics.ts'
import { PASSCODE_LENGTH } from './lockStorage.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  title: string
  // Shown under the title, such as why the last try failed
  message?: string | null
  isError?: boolean
  disabled?: boolean
  biometrics?: Biometrics | null
  onBiometrics?: () => void
  onComplete: (passcode: string) => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

/** Six dots and a keypad, as on the phone's own lock screen, with Face ID or a fingerprint beside the 0. */
const PasscodePad = ({
  title,
  message,
  isError = false,
  disabled = false,
  biometrics,
  onBiometrics,
  onComplete,
}: Props) => {
  const theme = useTheme()
  const [typed, setTyped] = useState('')

  const press = (digit: string) => {
    const next = typed + digit
    if (next.length < PASSCODE_LENGTH) {
      setTyped(next)
      return
    }
    setTyped('')
    onComplete(next)
  }

  const key = (digit: string) => (
    <Pressable
      key={digit}
      testID={`passcode-key-${digit}`}
      accessibilityRole='button'
      disabled={disabled}
      style={({ pressed }) => [
        styles.key,
        { backgroundColor: pressed ? theme.pressed : theme.surface, opacity: disabled ? 0.4 : 1 },
      ]}
      onPress={() => {
        press(digit)
      }}
    >
      <Text style={[styles.digit, { color: theme.text }]}>{digit}</Text>
    </Pressable>
  )

  return (
    <View style={styles.pad}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole='header'>
        {title}
      </Text>
      <View style={styles.dots} accessible accessibilityLabel={`${typed.length} of ${PASSCODE_LENGTH} digits typed`}>
        {Array.from({ length: PASSCODE_LENGTH }, (_, index) => (
          <View
            key={index}
            style={[styles.dot, { borderColor: theme.text }, index < typed.length && { backgroundColor: theme.text }]}
          />
        ))}
      </View>
      <Text
        testID='passcode-message'
        accessibilityLiveRegion='polite'
        style={[styles.message, { color: isError ? theme.danger : theme.textMuted }]}
      >
        {message ?? ' '}
      </Text>
      <View style={styles.keys}>
        {KEYS.map(key)}
        {biometrics && onBiometrics ? (
          <Pressable
            testID='passcode-biometrics'
            accessibilityRole='button'
            accessibilityLabel={`Use ${biometrics.label}`}
            style={styles.key}
            onPress={onBiometrics}
          >
            <Icon name={biometrics.icon} size={30} color={theme.accent} />
          </Pressable>
        ) : (
          <View style={styles.key} />
        )}
        {key('0')}
        <Pressable
          testID='passcode-delete'
          accessibilityRole='button'
          accessibilityLabel='Delete'
          disabled={typed.length === 0}
          style={styles.key}
          onPress={() => {
            setTyped(typed.slice(0, -1))
          }}
        >
          <Icon name='backspace-outline' size={26} color={typed.length === 0 ? theme.textMuted : theme.text} />
        </Pressable>
      </View>
    </View>
  )
}

export default PasscodePad

const KEY_SIZE = 76

const styles = StyleSheet.create({
  pad: { alignItems: 'center', gap: 16 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 16 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5 },
  message: { minHeight: 20, textAlign: 'center' },
  keys: { flexDirection: 'row', flexWrap: 'wrap', width: KEY_SIZE * 3 + 24 * 2, gap: 16, columnGap: 24 },
  key: {
    width: KEY_SIZE,
    height: KEY_SIZE,
    borderRadius: KEY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digit: { fontSize: 30 },
})
