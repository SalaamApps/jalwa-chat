import type { DevicePlatform } from '@jalwa/shared/devices'
import type { PushKind } from '@jalwa/shared/pushes'

// Carries ids and no names or text, so Apple and Google never hold them: the phone fetches the text with the receipt
export type PushNotification = {
  platform: DevicePlatform
  token: string
  kind: PushKind
  // Whose account it is for, so a phone with several picks the right one on a tap and for its badge
  userId: string
  roomId: string
  messageId: string
  // From @important: breaks through focus modes on iPhone
  important: boolean
}

// As the platforms send it: with the signed receipt the phone posts back to /push/receipts
export type SignedPushNotification = PushNotification & { receipt: string }

export type PushSender = {
  // Sends each notification once. Answers the tokens Apple or Google said are no longer valid.
  send: (notifications: PushNotification[]) => Promise<{ invalidTokens: string[] }>
}
