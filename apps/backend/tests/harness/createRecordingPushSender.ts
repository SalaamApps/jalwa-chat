import type { PushNotification, PushSender } from '../../src/infra/push/PushSender.ts'

// A push sender that keeps what it was given, and answers the tokens listed as invalid
const createRecordingPushSender = ({ invalidTokens = [] }: { invalidTokens?: string[] } = {}) => {
  const sent: PushNotification[] = []
  const push: PushSender = {
    send: (notifications) => {
      sent.push(...notifications)
      return Promise.resolve({
        invalidTokens: notifications.flatMap((notification) =>
          invalidTokens.includes(notification.token) ? [notification.token] : [],
        ),
      })
    },
  }
  return { push, sent }
}

export default createRecordingPushSender
