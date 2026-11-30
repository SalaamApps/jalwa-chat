import type { SignedPushNotification } from './PushSender.ts'
import signJwt from './signJwt.ts'

type ServiceAccount = { project_id: string; client_email: string; private_key: string }

// FCM's HTTP v1 API takes one message per request
const CONCURRENCY = 50
// Google answers in well under a second, so one that hangs is given up on rather than holding the urgent lane
const REQUEST_TIMEOUT_MS = 10 * 1000 // 10 secs

/**
 * Sends to Firebase Cloud Messaging as data messages at high priority, which wake the app so it can show the
 * notification itself and post the delivery receipt.
 */
const createFcmSender = (serviceAccountJson: string) => {
  const account = JSON.parse(serviceAccountJson) as ServiceAccount
  let cached: { accessToken: string; expiresAt: number } | null = null

  const getAccessToken = async () => {
    if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.accessToken

    const issuedAt = Math.floor(Date.now() / 1000)
    const assertion = signJwt(
      {
        algorithm: 'RS256',
        claims: {
          iss: account.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.messaging',
          aud: 'https://oauth2.googleapis.com/token',
          iat: issuedAt,
          exp: issuedAt + 3600,
        },
      },
      account.private_key,
    )
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`FCM sign-in failed with ${response.status}`)
    const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number }
    cached = { accessToken: access_token, expiresAt: Date.now() + expires_in * 1000 }
    return access_token
  }

  return async (notifications: SignedPushNotification[]) => {
    const invalidTokens: string[] = []
    if (notifications.length === 0) return invalidTokens
    const accessToken = await getAccessToken()

    for (let start = 0; start < notifications.length; start += CONCURRENCY) {
      await Promise.all(
        notifications.slice(start, start + CONCURRENCY).map(async (notification) => {
          const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
            method: 'POST',
            headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
            body: JSON.stringify({
              message: {
                token: notification.token,
                data: {
                  userId: notification.userId,
                  roomId: notification.roomId,
                  messageId: notification.messageId,
                  title: notification.title,
                  body: notification.body,
                  important: String(notification.important),
                  ...(notification.receipt && { seq: String(notification.seq), receipt: notification.receipt }),
                },
                android: { priority: 'HIGH' },
              },
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }).catch((error: unknown) => {
            console.error('[PUSH] FCM request failed', error)
            return null
          })
          if (!response || response.ok) return

          const text = await response.text()
          // UNREGISTERED: the app was removed. A token FCM cannot parse never works either.
          if (response.status === 404 || text.includes('UNREGISTERED') || text.includes('registration token')) {
            invalidTokens.push(notification.token)
          } else {
            console.error('[PUSH] FCM refused a push', response.status, text)
          }
        }),
      )
    }
    return invalidTokens
  }
}

export default createFcmSender
