import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  fraction: number | null
  // The download keeps failing, such as offline, or the database on the phone could not be opened at all
  problem: 'download' | 'open' | null
}

const NOTES = {
  download: "Waiting for a connection. Your rooms will arrive as soon as there's one.",
  open: "Jalwa couldn't open your rooms on this phone. Sign out, then sign in again to start afresh.",
} as const

// While an account's rooms first arrive on the phone. Later launches skip it, as the rooms are already there
const FirstSyncScreen = ({ fraction, problem }: Props) => {
  const theme = useTheme()
  const { signOut } = useSession()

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
        {problem ? NOTES[problem] : 'This happens once. After this, Jalwa opens straight away, even offline.'}
      </Text>
      {/* Nothing is on the phone yet, so signing out loses nothing, and nobody is stuck here */}
      <Button testID='first-sync-sign-out' label='Sign out' variant='plain' onPress={() => void signOut()} />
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
