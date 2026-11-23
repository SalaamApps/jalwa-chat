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
  // From @important: breaks through focus modes on iPhone
  important: boolean
}

export type PushSender = {
  // Sends each notification once. Answers the tokens Apple or Google said are no longer valid.
  send: (notifications: PushNotification[]) => Promise<{ invalidTokens: string[] }>
}
