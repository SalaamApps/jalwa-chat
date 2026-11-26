import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { Platform } from 'react-native'

import { type PushData, pushDataOf } from './pushData.ts'
import { addUnreadRoom, readPushState } from './pushState.ts'

export const ANDROID_PUSH_TASK = 'jalwa-push'
export const CHANNEL_ID = 'messages'

// The same data message can reach both the task and, while the app is open, the received listener
const shown = new Set<string>()

/**
 * Android's pushes are data messages, which wake the app: it counts the room on the icon and shows the notification
 * itself, with a locked account's text hidden, as the extension does on iPhone. Once for each message.
 */
export const showDataPush = async (push: PushData) => {
  if (shown.has(push.messageId)) return
  shown.add(push.messageId)
  addUnreadRoom(push.userId, push.roomId)
  const isLocked = readPushState().lockedUserIds.includes(push.userId)
  await Notifications.scheduleNotificationAsync({
    content: {
      title: isLocked ? 'Jalwa' : (push.title ?? 'Jalwa'),
      body: isLocked ? 'New message' : (push.body ?? 'New message'),
      data: { userId: push.userId, roomId: push.roomId, messageId: push.messageId },
      sound: 'default',
    },
    trigger: { channelId: CHANNEL_ID },
  })
}

// Defined from the app's entry, index.ts, as a push can start the app without any screen.
// shortcut: Android's data messages, the channel and the background task are untested until the build has FCM
// (google-services.json); check in the Android pass. Android doesn't group by room yet
if (Platform.OS === 'android') {
  TaskManager.defineTask(ANDROID_PUSH_TASK, async ({ data, error }) => {
    if (error) return
    const push = pushDataOf(data)
    if (push) await showDataPush(push)
  })
}
