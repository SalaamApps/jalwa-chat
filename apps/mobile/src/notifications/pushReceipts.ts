import { File } from 'expo-file-system'

import { pushFolder } from './pushState.ts'
import { API_URL } from '../api/request.ts'
import request from '../api/request.ts'
import type { PushData } from './pushData.ts'

export type PushText = { title: string; body: string }

const postReceipt = ({ userId, messageId, kind, receipt }: PushData, { read }: { read: boolean }) =>
  request<PushText | null>('/push/receipts', { method: 'POST', body: { userId, messageId, kind, receipt, read } })

/**
 * Tells the backend a push arrived and answers the text to show, as pushes carry none. Null for a message deleted since,
 * or that the person can no longer read. Signed by the push's own receipt, so no session is needed.
 */
export const fetchPushText = async (push: PushData) => (push.receipt ? postReceipt(push, { read: false }) : null)

export const markPushRead = async (push: PushData) => {
  if (push.receipt) await postReceipt(push, { read: true })
}

// Where the iPhone's notification service extension fetches its text, as it can't read the app's settings
export const rememberApiUrl = () => {
  const folder = pushFolder()
  if (!folder) return
  new File(folder, 'api.json').write(JSON.stringify({ url: API_URL })).catch((error: unknown) => {
    console.warn('[PUSH] Could not save the API address for the extension', error)
  })
}
