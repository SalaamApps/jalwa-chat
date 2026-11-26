import { DevicePlatform } from '@jalwa/shared/devices'
import Constants from 'expo-constants'
import { File, Paths } from 'expo-file-system'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { v4 as uuid } from 'uuid'

import request from '../api/request.ts'
import type { Account } from '../auth/sessionStorage.ts'
import { databaseSizeOf } from '../sync/accountDatabases.ts'
import { type Install, keepAccounts, shouldSend } from './installEdits.ts'

const file = new File(Paths.document, 'push-install.json')

const readInstall = (): Install => {
  try {
    if (file.exists) return JSON.parse(file.textSync()) as Install
  } catch {
    // Unreadable: a new install, whose registering moves the token off the old one
  }
  return { installId: uuid(), deviceIds: {}, sent: {} }
}

export const isNotificationsAllowed = (permission: Notifications.NotificationPermissionsStatus) =>
  permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL

const pushTokenOf = async (allowed: boolean) => {
  if (!allowed) return null
  try {
    // The phone's own APNs or FCM token: the backend sends to Apple and Google itself
    return (await Notifications.getDevicePushTokenAsync()).data as string
  } catch (error) {
    console.warn('[PUSH] Could not get the push token', error)
    return null
  }
}

let registering: Promise<void> = Promise.resolve()

/**
 * Tells the backend about each account on the phone, as its own device row with the install's push token, so each
 * gets its pushes even while another is open. Only what changed, or once a day as the heartbeat member health reads,
 * unless forced, as when the token changes. Runs one at a time.
 */
export const registerDevices = (accounts: Account[], { force = false } = {}) => {
  registering = registering.then(async () => {
    let install = readInstall()
    const allowed = isNotificationsAllowed(await Notifications.getPermissionsAsync())
    const pushToken = await pushTokenOf(allowed)
    const device = {
      installId: install.installId,
      platform: Platform.OS === 'ios' ? DevicePlatform.ios : DevicePlatform.android,
      appVersion: Constants.expoConfig?.version ?? '0.0.0',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      notificationsAllowed: allowed,
      pushToken,
    }
    const what = JSON.stringify(device)

    for (const { userId, token } of accounts) {
      if (!shouldSend(install.sent[userId], what, Date.now(), force)) continue

      const deviceId = (install.deviceIds[userId] ??= uuid())
      try {
        await request(`/devices/${deviceId}`, {
          method: 'PUT',
          body: { ...device, databaseBytes: databaseSizeOf(userId) },
          token,
        })
        install.sent[userId] = { at: Date.now(), what }
      } catch (error) {
        // Tried again next time; a session the server ended is caught when its account next opens
        console.warn('[PUSH] Could not register the device', error)
      }
    }

    // Forgets accounts no longer on the phone
    install = keepAccounts(
      install,
      accounts.map((account) => account.userId),
    )
    await file.write(JSON.stringify(install))
  })
  registering = registering.catch((error: unknown) => {
    console.error('[PUSH] Could not register the devices', error)
  })
  return registering
}
