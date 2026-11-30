import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { Platform } from 'react-native'

import { answerPushAction, MESSAGE_CATEGORY } from './pushActions.ts'
import { type PushData, pushDataOf } from './pushData.ts'
import { postPushReceipt } from './pushReceipts.ts'
import { addUnreadRoom, readPushState } from './pushState.ts'

export const ANDROID_PUSH_TASK = 'jalwa-push'
export const CHANNEL_ID = 'messages'

// The same data message can reach both the task and, while the app is open, the received listener
const shown = new Set<string>()

/**
 * Android's pushes are data messages, which wake the app: it counts the room on the icon and shows the notification
 * itself, with a locked account's text hidden, as the extension does on iPhone, and says it arrived. Once for each
 * message, and one notification for each room, the latest message replacing the one before.
 */
export const showDataPush = async (push: PushData) => {
  if (shown.has(push.messageId)) return
  shown.add(push.messageId)
  addUnreadRoom(push.userId, push.roomId)
  const isLocked = readPushState().lockedUserIds.includes(push.userId)
  await Notifications.scheduleNotificationAsync({
    // Android's tag, so a room's notifications replace each other rather than pile up
    identifier: `room-${push.roomId}`,
    content: {
      title: isLocked ? 'Jalwa' : (push.title ?? 'Jalwa'),
      body: isLocked ? 'New message' : (push.body ?? 'New message'),
      data: { ...push, title: undefined, body: undefined },
      sound: 'default',
      ...(!isLocked && { categoryIdentifier: MESSAGE_CATEGORY }),
    },
    trigger: { channelId: CHANNEL_ID },
  })
  postPushReceipt(push).catch((error: unknown) => {
    console.warn('[PUSH] Could not say the push arrived', error)
  })
}

// Defined from the app's entry, index.ts, as a push can start the app without any screen.
// shortcut: Android's data messages, the channel, the background task and its actions are untested until the build has
// FCM (google-services.json); check in the Android pass
if (Platform.OS === 'android') {
  TaskManager.defineTask(ANDROID_PUSH_TASK, async ({ data, error }) => {
    if (error) return
    // Reply or Mark read, pressed while the app was in the background or closed
    if (typeof data === 'object' && data !== null && 'actionIdentifier' in data) {
      await answerPushAction(data as Notifications.NotificationResponse)
      return
    }
    const push = pushDataOf(data)
    if (push) await showDataPush(push)
  })
}
