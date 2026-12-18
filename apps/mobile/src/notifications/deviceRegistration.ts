import { DevicePlatform, DeviceProblemKind } from '@jalwa/shared/devices'
import Constants from 'expo-constants'
import { File, Paths } from 'expo-file-system'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { v4 as uuid } from 'uuid'

import request, { API_URL } from '../api/request.ts'
import type { Account } from '../auth/sessionStorage.ts'
import { reportProblem, sendProblems } from '../problems/problemReports.ts'
import { databaseSizeOf } from '../sync/accountDatabases.ts'
import { type Install, keepAccounts, shouldSend } from './installEdits.ts'
import { pushFolder } from './pushState.ts'

const file = new File(Paths.document, 'push-install.json')

const readInstall = (): Install => {
  try {
    if (file.exists) return JSON.parse(file.textSync()) as Install
  } catch {
    // Unreadable: a new install, whose registering moves the token off the old one
  }
  return { installId: uuid(), deviceIds: {}, sent: {} }
}

// This install's id, which proves to the backend that a push's receipt comes from the phone it was sent to
export const installIdOf = () => readInstall().installId

// Where the iPhone's notification service extension fetches a push's text, and the install's id to do it with, as it
// can't read the app's own files
const rememberForExtension = (installId: string) => {
  const folder = pushFolder()
  if (!folder) return
  new File(folder, 'api.json').write(JSON.stringify({ url: API_URL, installId })).catch((error: unknown) => {
    console.warn('[PUSH] Could not save the API address for the extension', error)
  })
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
    reportProblem(DeviceProblemKind.pushToken, error)
    return null
  }
}

let registering: Promise<void> = Promise.resolve()

type RegisterOptions = {
  force?: boolean
  // An account's first sync, just finished. Kept, so it's sent later if the phone is offline now
  firstSync?: { userId: string; ms: number }
}

/**
 * Tells the backend about each account on the phone, as its own device row with the install's push token, so each
 * gets its pushes even while another is open. Only what changed, or once a day as the heartbeat member health reads,
 * unless forced, as when the token changes. Then sends what went wrong in the app since. Runs one at a time.
 */
export const registerDevices = (accounts: Account[], { force = false, firstSync }: RegisterOptions = {}) => {
  registering = registering.then(async () => {
    let install = readInstall()
    if (firstSync) install.firstSyncMs = { ...install.firstSyncMs, [firstSync.userId]: firstSync.ms }
    // Kept before the backend hears of it, as a push can come as soon as it has
    if (!file.exists) await file.write(JSON.stringify(install))
    rememberForExtension(install.installId)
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

    for (const { userId, token } of accounts) {
      const firstSyncMs = install.firstSyncMs?.[userId]
      const what = JSON.stringify({ ...device, firstSyncMs })
      if (!shouldSend(install.sent[userId], what, Date.now(), force)) continue

      const deviceId = (install.deviceIds[userId] ??= uuid())
      try {
        await request(`/devices/${deviceId}`, {
          method: 'PUT',
          body: { ...device, firstSyncMs, databaseBytes: databaseSizeOf(userId) },
          token,
        })
        install.sent[userId] = { at: Date.now(), what }
      } catch (error) {
        // Tried again next time; a session the server ended is caught when its account next opens
        console.warn('[PUSH] Could not register the device', error)
      }
    }

    // To the device rows the backend has, as it refuses problems for any other
    const registered = accounts.filter((account) => install.sent[account.userId] && install.deviceIds[account.userId])
    await sendProblems(
      registered.map((account) => account.userId),
      async (userId, problems) => {
        const account = registered.find(($account) => $account.userId === userId)
        await request(`/devices/${install.deviceIds[userId]}/problems`, {
          method: 'POST',
          body: { appVersion: device.appVersion, problems },
          token: account?.token,
        })
      },
    )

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
