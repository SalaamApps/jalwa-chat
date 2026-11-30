import * as Notifications from 'expo-notifications'
import { v4 as uuid } from 'uuid'

import { pushDataOfRequest } from './pushData.ts'
import { postPushReceipt } from './pushReceipts.ts'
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
// The listener and Android's background task can both hear the same answer
const answered = new Set<string>()

/**
 * Reply or Mark read, pressed on a notification without opening the app. A reply is sent as the push's account and
 * marks the room read, as answering in the room would; one that fails says so in a notification, so it isn't lost
 * unseen.
 */
export const answerPushAction = async ({
  actionIdentifier,
  userText,
  notification,
}: Notifications.NotificationResponse) => {
  const key = `${notification.request.identifier}:${actionIdentifier}`
  if (answered.has(key)) return
  answered.add(key)
  const push = pushDataOfRequest(notification.request)
  if (!push) return

  try {
    if (actionIdentifier === REPLY_ACTION) {
      const content = userText?.trim()
      if (!content) return
      const { accounts } = await readAccounts()
      const account = accounts.find((candidate) => candidate.userId === push.userId)
      // Signed out on this phone since the push
      if (!account) return
      await request(`/rooms/${push.roomId}/messages`, {
        method: 'POST',
        body: { id: uuid(), content, replyToMessageId: null },
        token: account.token,
      })
    } else if (actionIdentifier !== MARK_READ_ACTION) {
      return
    }
    await Notifications.dismissNotificationAsync(notification.request.identifier)
    await postPushReceipt(push, { read: true })
  } catch (error) {
    console.warn('[PUSH] Could not answer the notification', error)
    if (actionIdentifier !== REPLY_ACTION) return
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Your reply wasn’t sent',
        body: userText ?? '',
        data: { userId: push.userId, roomId: push.roomId, messageId: push.messageId },
      },
      trigger: null,
    })
  }
}
