import { File, Paths } from 'expo-file-system'
import * as Notifications from 'expo-notifications'
import { useCallback, useEffect, useState } from 'react'
import { Alert, AppState, Linking, Platform, Settings } from 'react-native'

import { isNotificationsAllowed, registerDevices } from './deviceRegistration.ts'
import { useSession } from '../auth/SessionContext.tsx'

// Whether the app has asked, kept where uninstalling wipes it, as a reinstall asks the phone again
const asked = new File(Paths.document, 'notifications-asked')

const hasAsked = () => asked.exists
// Banners already on screen, such as the room list's, look again once the question has been asked
const askedListeners = new Set<() => void>()
const markAsked = async () => {
  await asked.write('')
  for (const listener of askedListeners) listener()
}

// So screens asking at once ask only once
let isAsking = false

// End-to-end runs open rooms without the question, unless a flow launches the app with e2eAskNotifications, which iOS
// puts in the app's settings
const isAskingInRun = () =>
  process.env.EXPO_PUBLIC_E2E !== '1' || (Platform.OS === 'ios' && Boolean(Settings.get('e2eAskNotifications')))

/**
 * Notifications on this phone: whether they're allowed, re-read whenever the app comes back as the person may have
 * changed it in the phone's settings, and a way to turn them on: the phone's own question, or its settings once it
 * has been answered no.
 */
export const useNotificationPermission = () => {
  const { accounts } = useSession()
  const [permission, setPermission] = useState<Notifications.NotificationPermissionsStatus | null>(null)
  const [wasAsked, setWasAsked] = useState(hasAsked)

  const refresh = useCallback(() => {
    setWasAsked(hasAsked())
    Notifications.getPermissionsAsync()
      .then(setPermission)
      .catch((error: unknown) => {
        console.warn('[PUSH] Could not read the notification permission', error)
      })
  }, [])

  useEffect(() => {
    refresh()
    askedListeners.add(refresh)
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh()
    })
    return () => {
      askedListeners.delete(refresh)
      subscription.remove()
    }
  }, [refresh])

  const turnOn = useCallback(async () => {
    const current = await Notifications.getPermissionsAsync()
    if (!current.canAskAgain) {
      await Linking.openSettings()
      return
    }
    await markAsked()
    setPermission(await Notifications.requestPermissionsAsync())
    await registerDevices(accounts, { force: true })
  }, [accounts])

  const isAllowed = permission ? isNotificationsAllowed(permission) : null
  // Off once the person has been asked, here or in the phone's settings. Android says denied before it has ever asked,
  // so only the phone's refusing to ask again counts as an answer
  const isOff = permission !== null && !isAllowed && (wasAsked || !permission.canAskAgain)

  return { isAllowed, isOff, turnOn }
}

/**
 * Asks once whether to tell the person about new messages, once they are signed in and past the first steps, with a
 * sentence on why first, since the phone's own question can only be asked once.
 */
export const useAskForNotificationsOnce = () => {
  const { turnOn } = useNotificationPermission()

  useEffect(() => {
    const ask = async () => {
      if (isAsking || hasAsked() || !isAskingInRun()) return
      isAsking = true
      const permission = await Notifications.getPermissionsAsync()
      // Android says denied, not undetermined, before it has ever asked, but can still ask then
      if (isNotificationsAllowed(permission) || !permission.canAskAgain) return

      await markAsked()
      Alert.alert(
        'Get told about new messages?',
        'Jalwa lets you know when someone writes in your rooms. You choose which rooms, and quiet hours, in Settings.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Continue', onPress: () => void turnOn() },
        ],
      )
    }
    ask()
      .catch((error: unknown) => {
        console.warn('[PUSH] Could not ask about notifications', error)
      })
      .finally(() => {
        isAsking = false
      })
  }, [turnOn])
}
