import { createHmac, timingSafeEqual } from 'node:crypto'

type PushReceipt = { userId: string; messageId: string }

/**
 * A push's receipt: proof that the backend pushed this message to this person, so the phone can fetch its text, say it
 * arrived, or mark the room read from the notification, without the session token, which the iPhone's extension can't
 * read. It only answers with that message, while that person can still read it, and only moves their cursor up to it.
 * Apple and Google carry it, so it works only with the install's id too, which they never see.
 */
export const signPushReceipt = (secretKey: string, { userId, messageId }: PushReceipt) =>
  createHmac('sha256', secretKey).update(`push-receipt:${userId}:${messageId}`).digest('hex')

export const isPushReceipt = (secretKey: string, receipt: PushReceipt, signature: string) => {
  const expected = Buffer.from(signPushReceipt(secretKey, receipt))
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
