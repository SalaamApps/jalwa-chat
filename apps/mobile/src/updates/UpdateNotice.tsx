import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAppUpdate } from './AppUpdateContext.tsx'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * A line at the bottom of every tab once an update has downloaded, to restart onto it now. Closing it hides it until
 * the next update; Settings still offers the restart, and the update is used from the next launch anyway.
 */
const UpdateNotice = () => {
  const theme = useTheme()
  const { status, isNoticeDismissed, restart, dismissNotice } = useAppUpdate()
  if (status !== 'ready' || isNoticeDismissed) return null

  return (
    // The view's own safe area, which on iOS includes the tab bar floating over the tab
    <SafeAreaView edges={['bottom']}>
      <View
        testID='update-notice'
        style={[styles.bar, { backgroundColor: theme.surfaceRaised, borderColor: theme.line }]}
      >
        <Icon name='arrow-up-circle-outline' size={22} color={theme.accent} />
        <Text style={[styles.text, { color: theme.text }]}>A new version of Jalwa is ready.</Text>
        <Pressable testID='update-notice-restart' accessibilityRole='button' hitSlop={8} onPress={() => void restart()}>
          <Text style={[styles.restart, { color: theme.accent }]}>Restart</Text>
        </Pressable>
        <Pressable
          testID='update-notice-close'
          accessibilityRole='button'
          accessibilityLabel='Not now'
          hitSlop={8}
          onPress={dismissNotice}
        >
          <Icon name='close' size={20} color={theme.textMuted} />
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

export default UpdateNotice

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, fontSize: 15 },
  restart: { fontSize: 15, fontWeight: '600' },
})
