import type { NotificationRequest } from 'expo-notifications'

// Who a push is for and what it is about, as the backend sends it (docs/architecture/push.md)
export type PushData = {
  userId: string
  roomId: string
  messageId: string
  // What the push is about and its signed receipt, for fetching its text, which says it arrived, or marking it read;
  // missing on notifications the app makes itself
  kind?: string
  receipt?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const fromRecord = (value: unknown): PushData | null => {
  if (!isRecord(value)) return null
  const { userId, roomId, messageId, kind, receipt } = value
  if (typeof userId !== 'string' || typeof roomId !== 'string' || typeof messageId !== 'string') return null
  return {
    userId,
    roomId,
    messageId,
    ...(typeof kind === 'string' && typeof receipt === 'string' && { kind, receipt }),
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

// Android's background task gets a notification's data as JSON, as a Reply or Mark read pressed with the app closed
const parsedDataStringOf = (content: unknown) => {
  if (!isRecord(content) || typeof content.dataString !== 'string') return null
  try {
    return JSON.parse(content.dataString) as unknown
  } catch {
    return null
  }
}

export const pushDataOfRequest = (request: NotificationRequest): PushData | null =>
  pushDataOf(request.content.data) ?? pushDataOf(parsedDataStringOf(request.content)) ?? pushDataOf(request.trigger)
