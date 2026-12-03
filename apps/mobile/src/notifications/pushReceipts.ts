import request from '../api/request.ts'
import { installIdOf } from './deviceRegistration.ts'
import type { PushData } from './pushData.ts'

export type PushText = { title: string; body: string }

const postReceipt = ({ userId, messageId, kind, receipt }: PushData, { read }: { read: boolean }) =>
  request<PushText | null>('/push/receipts', {
    method: 'POST',
    body: { userId, installId: installIdOf(), messageId, kind, receipt, read },
  })

/**
 * Tells the backend a push arrived and answers the text to show, as pushes carry none. Null for a message deleted since,
 * or that the person can no longer read. Signed in by the push's own receipt and the install's id, so no session is needed.
 */
export const fetchPushText = async (push: PushData) => (push.receipt ? postReceipt(push, { read: false }) : null)

export const markPushRead = async (push: PushData) => {
  if (push.receipt) await postReceipt(push, { read: true })
}
