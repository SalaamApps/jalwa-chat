import * as Notifications from 'expo-notifications'
import { v4 as uuid } from 'uuid'

import { type PushData, pushDataOfRequest } from './pushData.ts'
import { markPushRead } from './pushReceipts.ts'
import { readPushState } from './pushState.ts'
import request from '../api/request.ts'
import { readAccounts } from '../auth/sessionStorage.ts'

// The notification's category: a locked account's pushes have none, so their text can't be answered from outside it
export const MESSAGE_CATEGORY = 'message'
export const REPLY_ACTION = 'reply'
export const MARK_READ_ACTION = 'mark-read'

export const setUpPushActions = () =>
  Notifications.setNotificationCategoryAsync(MESSAGE_CATEGORY, [
    {
      identifier: REPLY_ACTION,
      buttonTitle: 'Reply',
      textInput: { submitButtonTitle: 'Send', placeholder: 'Message' },
      // The phone unlocks first, as the session token is kept until then
      options: { opensAppToForeground: false, isAuthenticationRequired: true },
    },
    { identifier: MARK_READ_ACTION, buttonTitle: 'Mark read', options: { opensAppToForeground: false } },
  ])

// shortcut: on iPhone a Reply or Mark read pressed while the app is closed (not just in the background) reaches no JS
// listener, so it is lost; a notification content extension, or answering in the service extension, would fix it
// The listener and Android's background task can both hear the same answer. By account and message, as an account's
// notifications for a room share one identifier on Android
const answered = new Set<string>()

const sayNotSent = (push: PushData, body: string) =>
  Notifications.scheduleNotificationAsync({
    content: {
      title: 'Your reply wasn’t sent',
      body,
      data: { userId: push.userId, roomId: push.roomId, messageId: push.messageId },
    },
    trigger: null,
  })

/**
 * Reply or Mark read, pressed on a notification without opening the app. A reply is sent as the push's account and
 * marks the room read, as answering in the room would; one that fails says so in a notification, so it isn't lost
 * unseen. An account locked since the notification came can't be answered from it.
 */
export const answerPushAction = async ({
  actionIdentifier,
  userText,
  notification,
}: Notifications.NotificationResponse) => {
  const push = pushDataOfRequest(notification.request)
  if (!push || (actionIdentifier !== REPLY_ACTION && actionIdentifier !== MARK_READ_ACTION)) return
  const key = `${push.userId}:${push.kind}:${push.messageId}:${actionIdentifier}`
  if (answered.has(key)) return
  answered.add(key)

  // Android keeps a reply spinning until the app changes its notification, so it goes whatever happens next
  await Notifications.dismissNotificationAsync(notification.request.identifier).catch((error: unknown) => {
    console.warn('[PUSH] Could not dismiss the notification', error)
  })

  if (readPushState().lockedUserIds.includes(push.userId)) {
    if (actionIdentifier === REPLY_ACTION) await sayNotSent(push, 'Open Jalwa and unlock the account to reply.')
    return
  }

  if (actionIdentifier === REPLY_ACTION) {
    const content = userText?.trim()
    if (!content) return
    try {
      const { accounts } = await readAccounts()
      const account = accounts.find((candidate) => candidate.userId === push.userId)
      // Signed out on this phone since the push
      if (!account) {
        await sayNotSent(push, 'Open Jalwa and sign in to reply.')
        return
      }
      await request(`/rooms/${push.roomId}/messages`, {
        method: 'POST',
        body: { id: uuid(), content, replyToMessageId: null },
        token: account.token,
      })
    } catch (error) {
      console.warn('[PUSH] Could not send the reply', error)
      answered.delete(key)
      await sayNotSent(push, content)
      return
    }
  }

  try {
    await markPushRead(push)
  } catch (error) {
    console.warn('[PUSH] Could not mark the room read', error)
  }
}
