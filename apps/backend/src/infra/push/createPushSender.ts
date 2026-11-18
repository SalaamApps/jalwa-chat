import { DevicePlatform } from '@jalwa/shared/devices'

import createApnsSender from './createApnsSender.ts'
import createFcmSender from './createFcmSender.ts'
import type { PushNotification, PushSender } from './PushSender.ts'

type CreatePushSender = {
  apns: Parameters<typeof createApnsSender>[0] | null
  fcmServiceAccount: string | null
}

/**
 * Sends each notification through Apple or Google by the device's platform. A platform with no credentials set drops
 * its notifications, so a backend without push still runs.
 */
const createPushSender = ({ apns, fcmServiceAccount }: CreatePushSender): PushSender => {
  const sendApns = apns ? createApnsSender(apns) : null
  const sendFcm = fcmServiceAccount ? createFcmSender(fcmServiceAccount) : null
  if (!sendApns) console.warn('[PUSH] APNs is not set up, so iPhones get no pushes')
  if (!sendFcm) console.warn('[PUSH] FCM is not set up, so Android phones get no pushes')

  const byPlatform = (notifications: PushNotification[], platform: DevicePlatform) =>
    notifications.filter((notification) => notification.platform === platform)

  return {
    send: async (notifications) => {
      const [apple, google] = await Promise.all([
        sendApns?.(byPlatform(notifications, DevicePlatform.ios)) ?? [],
        sendFcm?.(byPlatform(notifications, DevicePlatform.android)) ?? [],
      ])
      return { invalidTokens: [...apple, ...google] }
    },
  }
}

export default createPushSender
