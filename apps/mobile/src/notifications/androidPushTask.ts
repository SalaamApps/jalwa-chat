import { fallbackPushTextOf, PushKind } from '@jalwa/shared/pushes'
import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { Platform } from 'react-native'

import { answerPushAction, categoryOf } from './pushActions.ts'
import { type PushData, pushDataOf } from './pushData.ts'
import { fetchPushText, type PushText } from './pushReceipts.ts'
import { addUnreadRoom, readPushState } from './pushState.ts'
import syncForPush from '../sync/syncForPush.ts'

export const ANDROID_PUSH_TASK = 'jalwa-push'
export const CHANNEL_ID = 'messages'
// A nudge's own channel, as Android sets a notification's vibration by its channel
export const NUDGE_CHANNEL_ID = 'nudges'
// Three short buzzes and a long one, as wait and buzz in turn, so a nudge feels unlike a message
export const NUDGE_VIBRATION_MS = [0, 120, 80, 120, 80, 120, 200, 500]

const channelOf = (push: PushData) => (push.kind === PushKind.nudge ? NUDGE_CHANNEL_ID : CHANNEL_ID)

// The same data message can reach both the task and, while the app is open, the received listener. Only for a minute, as
// a message can have several reminders
const DUPLICATE_WITHIN_MS = 60 * 1000 // 1 min
const receivedAtByPush = new Map<string, number>()

// The latest message in each notification, as two pushes' texts can arrive in the other order
const latestMessageIds = new Map<string, string>()

// How long the text has to arrive before a push shows without it
const FALLBACK_AFTER_SECONDS = 8

const schedulePush = (push: PushData, text: PushText | null, trigger: Notifications.NotificationTriggerInput) => {
  const isLocked = readPushState().lockedUserIds.includes(push.userId)
  return Notifications.scheduleNotificationAsync({
    // Android's tag, so a room's notifications replace each other rather than pile up
    identifier: identifierOf(push),
    content: {
      ...(isLocked || !text ? fallbackPushTextOf(push.kind ?? PushKind.message) : text),
      data: push,
      sound: 'default',
      ...(!isLocked && { categoryIdentifier: categoryOf(push) }),
    },
    trigger,
  })
}

// By account too, as a parent and child on one phone can be in the same room, and each gets their own push
const identifierOf = ({ userId, roomId }: PushData) => `room-${userId}-${roomId}`

/**
 * Android's pushes are data messages, which wake the app: it counts the room on the icon, fetches the text, which says
 * the push arrived, and shows the notification itself, with a locked account's text hidden, as the extension does on
 * iPhone. One notification for each account's room, the latest message replacing the one before.
 */
export const showDataPush = async (push: PushData) => {
  const key = `${push.userId}:${push.kind}:${push.messageId}`
  if (Date.now() - (receivedAtByPush.get(key) ?? 0) < DUPLICATE_WITHIN_MS) return
  receivedAtByPush.set(key, Date.now())
  latestMessageIds.set(identifierOf(push), push.messageId)
  addUnreadRoom(push.userId, push.roomId)

  // Left to Android in case the connection hangs or the app is stopped, as JavaScript's timers don't run in the
  // background. shortcut: Android may show it some minutes late on a sleeping phone; exact alarms need a permission
  // that Google Play reviews, so ask for it only if people miss messages
  await schedulePush(push, null, {
    type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
    seconds: FALLBACK_AFTER_SECONDS,
    channelId: channelOf(push),
  })
  const text = await fetchPushText(push).catch((error: unknown) => {
    console.warn('[PUSH] Could not fetch the text of a push', error)
    return null
  })

  // A later message in the room shows instead
  if (latestMessageIds.get(identifierOf(push)) !== push.messageId) return
  await Notifications.cancelScheduledNotificationAsync(identifierOf(push))
  await schedulePush(push, text, { channelId: channelOf(push) })
}

// Defined from the app's entry, index.ts, as a push can start the app without any screen
if (Platform.OS === 'android') {
  TaskManager.defineTask(ANDROID_PUSH_TASK, async ({ data, error }) => {
    if (error) return
    // Reply or Mark read, pressed while the app was in the background or closed
    if (typeof data === 'object' && data !== null && 'actionIdentifier' in data) {
      await answerPushAction(data as Notifications.NotificationResponse)
      return
    }
    const push = pushDataOf(data)
    // Synced alongside, so the message is on the phone by the time the notification is opened
    if (push) await Promise.all([showDataPush(push), syncForPush(push)])
  })
}
