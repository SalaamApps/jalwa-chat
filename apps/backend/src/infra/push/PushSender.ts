import type { DevicePlatform } from '@jalwa/shared/devices'

export type PushNotification = {
  platform: DevicePlatform
  token: string
  title: string
  body: string
  // Whose account it is for, so a phone with several picks the right one on a tap and for its badge
  userId: string
  roomId: string
  messageId: string
  // The message's position, for its delivery receipt. Missing for reminders and messages in a thread
  seq?: number
  // From @important: breaks through focus modes on iPhone
  important: boolean
}

// As the platforms send it: with the signed receipt the phone posts back to /push/receipts
export type SignedPushNotification = PushNotification & { receipt: string | null }

export type PushSender = {
  // Sends each notification once. Answers the tokens Apple or Google said are no longer valid.
  send: (notifications: PushNotification[]) => Promise<{ invalidTokens: string[] }>
}
