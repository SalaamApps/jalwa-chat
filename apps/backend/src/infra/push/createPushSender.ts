import { DevicePlatform } from '@jalwa/shared/devices'

import createApnsSender from './createApnsSender.ts'
import createFcmSender from './createFcmSender.ts'
import type { PushSender, SignedPushNotification } from './PushSender.ts'
import { signPushReceipt } from '../../domains/push/pushReceipt.ts'

type CreatePushSender = {
  apns: Parameters<typeof createApnsSender>[0] | null
  fcmServiceAccount: string | null
  secretKey: string
}

/**
 * Sends each notification through Apple or Google by the device's platform. A platform with no credentials set drops
 * its notifications, so a backend without push still runs.
 */
const createPushSender = ({ apns, fcmServiceAccount, secretKey }: CreatePushSender): PushSender => {
  const sendApns = apns ? createApnsSender(apns) : null
  const sendFcm = fcmServiceAccount ? createFcmSender(fcmServiceAccount) : null
  if (!sendApns) console.warn('[PUSH] APNs is not set up, so iPhones get no pushes')
  if (!sendFcm) console.warn('[PUSH] FCM is not set up, so Android phones get no pushes')

  const byPlatform = (notifications: SignedPushNotification[], platform: DevicePlatform) =>
    notifications.filter((notification) => notification.platform === platform)

  return {
    send: async (unsigned) => {
      const notifications = unsigned.map((notification) => ({
        ...notification,
        receipt:
          notification.seq === undefined
            ? null
            : signPushReceipt(secretKey, {
                userId: notification.userId,
                roomId: notification.roomId,
                seq: notification.seq,
              }),
      }))
      const [apple, google] = await Promise.all([
        sendApns?.(byPlatform(notifications, DevicePlatform.ios)) ?? [],
        sendFcm?.(byPlatform(notifications, DevicePlatform.android)) ?? [],
      ])
      return { invalidTokens: [...apple, ...google] }
    },
  }
}

export default createPushSender
