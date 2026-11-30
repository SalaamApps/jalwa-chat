import { File } from 'expo-file-system'

import { pushFolder } from './pushState.ts'
import { API_URL } from '../api/request.ts'
import request from '../api/request.ts'
import type { PushData } from './pushData.ts'

/**
 * Tells the backend a push arrived, for the sender's two ticks, or that it was marked read from the notification.
 * Signed by the push's own receipt, so no session is needed. Reminders and messages in a thread carry none.
 */
export const postPushReceipt = async (push: PushData, { read = false } = {}) => {
  if (!push.receipt || push.seq === undefined) return
  await request('/push/receipts', {
    method: 'POST',
    body: { userId: push.userId, roomId: push.roomId, seq: push.seq, receipt: push.receipt, read },
  })
}

// Where the iPhone's notification service extension posts its receipts, as it can't read the app's settings
export const rememberApiUrl = () => {
  const folder = pushFolder()
  if (!folder) return
  new File(folder, 'api.json').write(JSON.stringify({ url: API_URL })).catch((error: unknown) => {
    console.warn('[PUSH] Could not save the API address for receipts', error)
  })
}
