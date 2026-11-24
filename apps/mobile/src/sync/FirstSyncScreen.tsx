import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

type Props = {
  fraction: number | null
  failing: boolean
}

// While an account's rooms first arrive on the phone. Later launches skip it, as the rooms are already there
const FirstSyncScreen = ({ fraction, failing }: Props) => {
  const theme = useTheme()

  return (
    <View testID='first-sync' style={[styles.screen, { backgroundColor: theme.background }]}>
      <Text accessibilityRole='header' style={[styles.title, { color: theme.text }]}>
        Getting your rooms ready
      </Text>
      {fraction === null ? (
        <ActivityIndicator color={theme.accent} />
      ) : (
        <View
          accessibilityRole='progressbar'
          accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
          style={[styles.track, { backgroundColor: theme.surface }]}
        >
          <View style={[styles.bar, { backgroundColor: theme.accent, width: `${fraction * 100}%` }]} />
        </View>
      )}
      <Text style={[styles.note, { color: theme.textMuted }]}>
        {failing
          ? "Waiting for a connection. Your rooms will arrive as soon as there's one."
          : 'This happens once. After this, Jalwa opens straight away, even offline.'}
      </Text>
    </View>
  )
}

export default FirstSyncScreen

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 20 },
  title: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
  track: { width: '100%', maxWidth: 320, height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 3 },
  note: { fontSize: 15, lineHeight: 20, textAlign: 'center', maxWidth: 320 },
})
