// uuid, which makes ids for local writes, and the database keys need crypto.getRandomValues, which Hermes lacks
import 'react-native-get-random-values'

import { useFonts } from 'expo-font'
import { SplashScreen, Stack } from 'expo-router'
import { ShareIntentProvider } from 'expo-share-intent'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { LogBox, Platform, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { SessionProvider, useSession } from '../auth/SessionContext.tsx'
import { MATERIAL_SYMBOL_FONTS } from '../components/Icon.tsx'
import { AppLockProvider } from '../lock/AppLockContext.tsx'
import NotificationsProvider from '../notifications/NotificationsProvider.tsx'
import useTheme from '../theme/useTheme.ts'
import useStartupUpdate from '../updates/useStartupUpdate.ts'

// React Native warns when a native animation reports to no listener, which sheets and lists do harmlessly
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered'])
// End-to-end runs see no warning toasts, which sit over the bottom of the screen and catch Maestro's taps; Metro still
// prints every warning
if (process.env.EXPO_PUBLIC_E2E === '1') LogBox.ignoreAllLogs()

// Kept up until the stored session is read, so nobody sees the sign-in screen flash before their rooms, and on a first
// launch until the newest update is in
void SplashScreen.preventAutoHideAsync()

const RootStack = () => {
  const theme = useTheme()
  const { ready, session } = useSession()
  const isStartupUpdateDone = useStartupUpdate(ready ? session === null : null)
  const isShown = ready && isStartupUpdateDone

  useEffect(() => {
    if (isShown) SplashScreen.hide()
  }, [isShown])

  if (!isShown) return null

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.accent,
          headerTitleStyle: { color: theme.text },
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Protected guard={session !== null}>
          <Stack.Screen name='(app)' options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={session === null}>
          <Stack.Screen name='sign-in' options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Screen name='test-update' options={{ headerShown: false, presentation: 'modal' }} />
      </Stack>
    </>
  )
}

const SHARE_OPTIONS = { resetOnBackground: false }

const RootLayout = () => {
  // Android draws Material Symbols from these fonts; not awaited, as an icon shows once its font is in
  useFonts(Platform.OS === 'android' ? MATERIAL_SYMBOL_FONTS : {})

  return (
    // What another app shares is read before anything else, as the package asks, and kept, even through Face ID asking
    // for an account's lock, until the share screen uses or drops it
    <ShareIntentProvider options={SHARE_OPTIONS}>
      <GestureHandlerRootView style={styles.root}>
        <SessionProvider>
          <AppLockProvider>
            <NotificationsProvider>
              <RootStack />
            </NotificationsProvider>
          </AppLockProvider>
        </SessionProvider>
      </GestureHandlerRootView>
    </ShareIntentProvider>
  )
}

export default RootLayout

const styles = StyleSheet.create({
  root: { flex: 1 },
})
