import { createHmac, timingSafeEqual } from 'node:crypto'

type PushReceipt = { userId: string; roomId: string; seq: number }

/**
 * A push's receipt: proof that the backend pushed this message's position to this person, so the phone can say it
 * arrived, or mark the room read from the notification, without the session token, which the iPhone's extension can't
 * read. It can only move that person's cursor in that room up to that message.
 */
export const signPushReceipt = (secretKey: string, { userId, roomId, seq }: PushReceipt) =>
  createHmac('sha256', secretKey).update(`push-receipt:${userId}:${roomId}:${seq}`).digest('hex')

export const isPushReceipt = (secretKey: string, receipt: PushReceipt, signature: string) => {
  const expected = Buffer.from(signPushReceipt(secretKey, receipt))
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
