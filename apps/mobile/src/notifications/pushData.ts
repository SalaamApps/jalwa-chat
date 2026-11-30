import type { NotificationRequest } from 'expo-notifications'

// Who a push is for and what it is about, as the backend sends it (docs/architecture/push.md)
export type PushData = {
  userId: string
  roomId: string
  messageId: string
  title?: string
  body?: string
  // The message's position and its signed receipt, for saying it arrived or marking it read; missing on reminders
  seq?: number
  receipt?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const fromRecord = (value: unknown): PushData | null => {
  if (!isRecord(value)) return null
  const { userId, roomId, messageId, title, body, receipt } = value
  // A number in the APNs payload, and a string in FCM's data
  const seq = typeof value.seq === 'string' ? Number(value.seq) : value.seq
  if (typeof userId !== 'string' || typeof roomId !== 'string' || typeof messageId !== 'string') return null
  return {
    userId,
    roomId,
    messageId,
    ...(typeof title === 'string' && { title }),
    ...(typeof body === 'string' && { body }),
    ...(typeof receipt === 'string' && typeof seq === 'number' && Number.isInteger(seq) && { seq, receipt }),
  }
}

/**
 * The push's data, wherever the platform put it: the notification's own data for one the app showed itself, the APNs
 * payload on iPhone, or the FCM message's data on Android.
 */
export const pushDataOf = (value: unknown): PushData | null => {
  const direct = fromRecord(value)
  if (direct) return direct
  if (!isRecord(value)) return null
  return (
    fromRecord(value.data) ??
    fromRecord(value.payload) ??
    (isRecord(value.remoteMessage) ? fromRecord(value.remoteMessage.data) : null)
  )
}

export const pushDataOfRequest = (request: NotificationRequest): PushData | null =>
  pushDataOf(request.content.data) ?? pushDataOf(request.trigger)
