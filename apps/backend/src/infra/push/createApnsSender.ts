import { connect } from 'node:http2'

import { fallbackPushTextOf } from '@jalwa/shared/pushes'

import type { SignedPushNotification } from './PushSender.ts'
import signJwt from './signJwt.ts'

type ApnsOptions = {
  // The .p8 key's contents
  key: string
  keyId: string
  teamId: string
  bundleId: string
  sandbox: boolean
}

// Apple accepts a token for an hour and refuses one renewed more often than every 20 minutes
const TOKEN_LIFETIME_MS = 40 * 60 * 1000
const REQUEST_TIMEOUT_MS = 10 * 1000

/**
 * Sends to Apple's push service over HTTP/2, one request per device on one connection. The notification service
 * extension on the phone sets the badge and posts the receipt for the text, so the push asks for it with
 * mutable-content, and shows what its alert says only if that fails.
 */
const createApnsSender = ({ key, keyId, teamId, bundleId, sandbox }: ApnsOptions) => {
  let cached: { token: string; madeAt: number } | null = null
  const authorisation = () => {
    if (!cached || Date.now() - cached.madeAt > TOKEN_LIFETIME_MS) {
      const madeAt = Date.now()
      cached = {
        token: signJwt({ algorithm: 'ES256', keyId, claims: { iss: teamId, iat: Math.floor(madeAt / 1000) } }, key),
        madeAt,
      }
    }
    return `bearer ${cached.token}`
  }

  return async (notifications: SignedPushNotification[]) => {
    if (notifications.length === 0) return []
    const session = connect(sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com')
    session.on('error', (error) => {
      console.error('[PUSH] APNs connection failed', error)
    })

    try {
      const results = await Promise.all(
        notifications.map((notification) => sendOne(session, authorisation(), bundleId, notification)),
      )
      return results.flatMap((result) => (result.invalid ? [result.token] : []))
    } finally {
      session.close()
    }
  }
}

export default createApnsSender

const sendOne = (
  session: ReturnType<typeof connect>,
  authorisation: string,
  bundleId: string,
  notification: SignedPushNotification,
) =>
  new Promise<{ token: string; invalid: boolean }>((resolve) => {
    const payload = {
      aps: {
        alert: fallbackPushTextOf(notification.kind),
        'thread-id': notification.roomId,
        'mutable-content': 1,
        sound: 'default',
        ...(notification.important ? { 'interruption-level': 'time-sensitive' } : {}),
      },
      userId: notification.userId,
      roomId: notification.roomId,
      messageId: notification.messageId,
      kind: notification.kind,
      receipt: notification.receipt,
    }
    const request = session.request({
      ':method': 'POST',
      ':path': `/3/device/${notification.token}`,
      authorization: authorisation,
      'apns-topic': bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    })

    let status = 0
    let body = ''
    request.on('response', (headers) => {
      status = Number(headers[':status'])
    })
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => {
      body += chunk
    })
    request.on('end', () => {
      // 410 means the app was removed. A malformed or foreign token never works either.
      const reason = readReason(body)
      const invalid = status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic'
      if (status !== 200 && !invalid) console.error('[PUSH] APNs refused a push', status, reason)
      resolve({ token: notification.token, invalid })
    })
    request.on('error', (error) => {
      console.error('[PUSH] APNs request failed', error)
      resolve({ token: notification.token, invalid: false })
    })
    // Apple answers in well under a second, so one that hangs is closed rather than held until the job's lease ends
    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.close()
    })
    request.end(JSON.stringify(payload))
  })

// Apple's error body is JSON with a reason. Anything else, such as a proxy's page, has no reason to read.
const readReason = (body: string) => {
  try {
    return body ? ((JSON.parse(body) as { reason?: string }).reason ?? '') : ''
  } catch {
    return ''
  }
}
