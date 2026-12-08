import { PushKind } from '@jalwa/shared/pushes'
import * as Notifications from 'expo-notifications'
import * as SecureStore from 'expo-secure-store'
import { v4 as uuid } from 'uuid'

import { type PushData, pushDataOfRequest } from './pushData.ts'
import { markPushRead } from './pushReceipts.ts'
import { readPushState } from './pushState.ts'
import request from '../api/request.ts'
import { readAccounts } from '../auth/sessionStorage.ts'
import safetyKeyOf from '../start/safetyReminder.ts'

// The notification's category: a locked account's pushes have none, so their text can't be answered from outside it.
// The iPhone's notification service extension picks the same, keep it in step
export const MESSAGE_CATEGORY = 'message'
export const REMINDER_CATEGORY = 'reminder'
export const REPLY_ACTION = 'reply'
export const MARK_READ_ACTION = 'mark-read'
export const SNOOZE_ACTION = 'snooze'
export const DONE_ACTION = 'done'

const SNOOZE_MS = 5 * 60 * 1000 // 5 mins

/** A reminder the person set offers Snooze and Mark as done; anything else, Reply and Mark read. */
export const categoryOf = (push: PushData) => (push.kind === PushKind.reminder ? REMINDER_CATEGORY : MESSAGE_CATEGORY)

export const setUpPushActions = () =>
  Promise.all([
    Notifications.setNotificationCategoryAsync(MESSAGE_CATEGORY, [
      {
        identifier: REPLY_ACTION,
        buttonTitle: 'Reply',
        textInput: { submitButtonTitle: 'Send', placeholder: 'Message' },
        // The phone unlocks first, as the session token is kept until then
        options: { opensAppToForeground: false, isAuthenticationRequired: true },
      },
      { identifier: MARK_READ_ACTION, buttonTitle: 'Mark read', options: { opensAppToForeground: false } },
    ]),
    Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
      { identifier: SNOOZE_ACTION, buttonTitle: 'Snooze', options: { opensAppToForeground: false } },
      { identifier: DONE_ACTION, buttonTitle: 'Mark as done', options: { opensAppToForeground: false } },
    ]),
  ])

const ACTIONS = new Set([REPLY_ACTION, MARK_READ_ACTION, SNOOZE_ACTION, DONE_ACTION])

// shortcut: on iPhone an action pressed while the app is closed (not just in the background) reaches no JS listener,
// so it is lost; a Snooze or Mark as done leaves the reminder overdue in the Reminders tab. A notification content
// extension would fix it
// The listener and Android's background task can both hear the same answer, moments apart. By account and message, as
// an account's notifications for a room share one identifier on Android. Only for a while, as a snoozed reminder comes
// back as the same message
const SAME_ANSWER_WITHIN_MS = 60 * 1000 // 1 min
const answeredAt = new Map<string, number>()

// Says what didn't happen, in a notification of its own, as the one pressed is gone. Tapping it opens the message
const sayNotDone = (push: PushData, title: string, body: string) =>
  Notifications.scheduleNotificationAsync({
    content: { title, body, data: { userId: push.userId, roomId: push.roomId, messageId: push.messageId } },
    trigger: null,
  })

const REPLY_NOT_SENT = 'Your reply wasn’t sent'

// What a reminder's Snooze or Mark as done says when it can't be done
const reminderNotChangedOf = (actionIdentifier: string) =>
  actionIdentifier === SNOOZE_ACTION
    ? { title: 'The reminder wasn’t snoozed', body: 'Open Jalwa to snooze it.' }
    : { title: 'The reminder wasn’t marked done', body: 'Open Jalwa to mark it done.' }

// The push's account's session token, or null once it is signed out on this phone
const tokenOf = async (userId: string) => {
  const { accounts } = await readAccounts()
  return accounts.find((account) => account.userId === userId)?.token ?? null
}

/**
 * Snooze or Mark as done, on a reminder the person set: moves it 5 minutes on, or marks it done, as the Reminders tab
 * would. One that can't be done says so in a notification, so the reminder isn't lost unseen.
 */
const answerReminder = async (push: PushData, actionIdentifier: string) => {
  const notChanged = reminderNotChangedOf(actionIdentifier)
  const body =
    actionIdentifier === SNOOZE_ACTION
      ? { remindAt: new Date(Date.now() + SNOOZE_MS).toISOString() }
      : { completedAt: new Date().toISOString() }
  try {
    const token = await tokenOf(push.userId)
    if (!token) {
      await sayNotDone(push, notChanged.title, 'Open Jalwa and sign in first.')
      return
    }
    await request(`/messages/${push.messageId}/saved`, { method: 'PUT', body, token })
  } catch (error) {
    console.warn('[PUSH] Could not change the reminder', error)
    await sayNotDone(push, notChanged.title, notChanged.body)
  }
}

/**
 * A button pressed on a notification without opening the app. A reply is sent as the push's account and marks the
 * room read, as answering in the room would; one that fails says so in a notification, so it isn't lost unseen. An
 * account locked since the notification came can't be answered from it.
 */
export const answerPushAction = async ({
  actionIdentifier,
  userText,
  notification,
}: Notifications.NotificationResponse) => {
  const push = pushDataOfRequest(notification.request)
  if (!push || !ACTIONS.has(actionIdentifier)) return
  const key = `${push.userId}:${push.kind}:${push.messageId}:${actionIdentifier}`
  if (Date.now() - (answeredAt.get(key) ?? 0) < SAME_ANSWER_WITHIN_MS) return
  answeredAt.set(key, Date.now())

  // Android keeps a reply spinning until the app changes its notification, so it goes whatever happens next
  await Notifications.dismissNotificationAsync(notification.request.identifier).catch((error: unknown) => {
    console.warn('[PUSH] Could not dismiss the notification', error)
  })

  const isReminder = actionIdentifier === SNOOZE_ACTION || actionIdentifier === DONE_ACTION
  if (readPushState().lockedUserIds.includes(push.userId)) {
    if (actionIdentifier === REPLY_ACTION) {
      await sayNotDone(push, REPLY_NOT_SENT, 'Open Jalwa and unlock the account to reply.')
    } else if (isReminder) {
      await sayNotDone(push, reminderNotChangedOf(actionIdentifier).title, 'Open Jalwa and unlock the account first.')
    }
    return
  }

  if (isReminder) {
    await answerReminder(push, actionIdentifier)
    return
  }

  if (actionIdentifier === REPLY_ACTION) {
    const content = userText?.trim()
    if (!content) return
    try {
      // Google Play's Families policy asks that a child sees the safety reminder before sending anything
      if ((await SecureStore.getItemAsync(safetyKeyOf(push.userId))) === 'false') {
        await sayNotDone(push, REPLY_NOT_SENT, 'Open Jalwa to reply.')
        return
      }
      const token = await tokenOf(push.userId)
      // Signed out on this phone since the push
      if (!token) {
        await sayNotDone(push, REPLY_NOT_SENT, 'Open Jalwa and sign in to reply.')
        return
      }
      await request(`/rooms/${push.roomId}/messages`, {
        method: 'POST',
        body: { id: uuid(), content, replyToMessageId: null },
        token,
      })
    } catch (error) {
      console.warn('[PUSH] Could not send the reply', error)
      answeredAt.delete(key)
      await sayNotDone(push, REPLY_NOT_SENT, content)
      return
    }
  }

  try {
    await markPushRead(push)
  } catch (error) {
    console.warn('[PUSH] Could not mark the room read', error)
  }
}
