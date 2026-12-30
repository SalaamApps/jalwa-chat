import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { type ReactNode, useEffect, useRef } from 'react'
import { PushKind } from '@jalwa/shared/pushes'
import { AppState, Platform, Vibration } from 'react-native'

import { ANDROID_PUSH_TASK, CHANNEL_ID, NUDGE_CHANNEL_ID, NUDGE_VIBRATION_MS, showDataPush } from './androidPushTask.ts'
import { registerDevices } from './deviceRegistration.ts'
import { answerPushAction, setUpPushActions } from './pushActions.ts'
import { pushDataOfRequest } from './pushData.ts'
import { isRoomOnScreen, openFromPush, takePendingOpen, usePendingOpen } from './pushOpen.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import syncForPush from '../sync/syncForPush.ts'

Notifications.setNotificationHandler({
  // Not for the room on screen, which shows the message itself
  handleNotification: (notification) => {
    const push = pushDataOfRequest(notification.request)
    const show = !push || !isRoomOnScreen(push)
    return Promise.resolve({
      shouldShowBanner: show,
      shouldShowList: show,
      shouldPlaySound: show,
      shouldSetBadge: false,
    })
  },
})

/**
 * Pushes for every account on the phone: registers each account's device, keeps it up to date, and on a tap opens
 * the push's account, which asks for its lock first if it has one, then its room at the message.
 */
const NotificationsProvider = ({ children }: { children: ReactNode }) => {
  const { ready, accounts, switchAccount } = useSession()
  const latestAccounts = useRef(accounts)
  latestAccounts.current = accounts
  const response = Notifications.useLastNotificationResponse()
  const handled = useRef<string | null>(null)

  useEffect(() => {
    if (ready) void registerDevices(accounts)
  }, [ready, accounts])

  useEffect(() => {
    // The daily heartbeat, and a permission changed in the phone's settings
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void registerDevices(latestAccounts.current)
    })
    const token = Notifications.addPushTokenListener(() => {
      void registerDevices(latestAccounts.current, { force: true })
    })
    setUpPushActions().catch((error: unknown) => {
      console.warn('[PUSH] Could not set up Reply and Mark read', error)
    })
    // Reply and Mark read, pressed while the app was open or in the background
    const answered = Notifications.addNotificationResponseReceivedListener((answer) => {
      if (answer.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) return
      void answerPushAction(answer)
    })
    const received = Notifications.addNotificationReceivedListener((notification) => {
      // A data message while the app is open has no notification of its own on Android
      const push = pushDataOfRequest(notification.request)
      if (push) void syncForPush(push)
      // An iPhone push can't carry a vibration, and Android's channel buzzes only for a notification it shows
      if (push?.kind === PushKind.nudge && (Platform.OS === 'ios' || isRoomOnScreen(push))) {
        Vibration.vibrate(NUDGE_VIBRATION_MS)
      }
      if (Platform.OS !== 'android' || notification.request.content.title || !push || isRoomOnScreen(push)) return
      showDataPush(push).catch((error: unknown) => {
        console.warn('[PUSH] Could not show the notification', error)
      })
    })
    if (Platform.OS === 'android') {
      // Settled, so a nudges channel that can't be made never stops every push
      Promise.allSettled([
        Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: 'Messages',
          importance: Notifications.AndroidImportance.HIGH,
        }),
        Notifications.setNotificationChannelAsync(NUDGE_CHANNEL_ID, {
          name: 'Nudges',
          importance: Notifications.AndroidImportance.HIGH,
          enableVibrate: true,
          vibrationPattern: NUDGE_VIBRATION_MS,
        }),
      ])
        .then(() => Notifications.registerTaskAsync(ANDROID_PUSH_TASK))
        .catch((error: unknown) => {
          console.warn('[PUSH] Could not set up Android notifications', error)
        })
    }
    return () => {
      appState.remove()
      token.remove()
      answered.remove()
      received.remove()
    }
  }, [])

  useEffect(() => {
    if (!ready || response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return
    // By date too, as a room's later notification has the same identifier on Android
    const { date, request } = response.notification
    const key = `${request.identifier}:${date}`
    if (handled.current === key) return
    handled.current = key

    const push = pushDataOfRequest(request)
    // A push for an account no longer on the phone opens nothing
    if (!push || !accounts.some((account) => account.userId === push.userId)) return
    openFromPush(push)
    switchAccount(push.userId)
  }, [ready, response, accounts, switchAccount])

  return children
}

export default NotificationsProvider

/** Opens the room of a tapped push once its account is open and unlocked, from inside its screens. */
export const PushOpener = () => {
  const { session } = useSession()
  const router = useRouter()
  const pending = usePendingOpen()
  const { isLocked } = useAppLock()

  useEffect(() => {
    // Waits for the lock, so the room doesn't open behind it
    if (isLocked || !session || pending?.userId !== session.userId) return
    const push = takePendingOpen(session.userId)
    if (push) router.push({ pathname: '/room/[roomId]', params: { roomId: push.roomId, messageId: push.messageId } })
  }, [pending, session, router, isLocked])

  return null
}
