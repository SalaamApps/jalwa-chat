import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { useState } from 'react'
import { StyleSheet, Text } from 'react-native'

import { isMutedAt, MUTED_FOREVER, mutedText } from './mutes.ts'
import { hasUnread } from './roomListItemsOf.ts'
import useRoomActions from './useRoomActions.ts'
import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  room: RoomListRow | null
  onClose: () => void
}

const HOUR_MS = 60 * 60 * 1000
// "Until tomorrow" ends at the start of the school day
const TOMORROW_HOUR = 8

const tomorrowMorning = () => {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(TOMORROW_HOUR, 0, 0, 0)
  return date
}

const MUTE_CHOICES = [
  { key: 'hour', label: 'For 1 hour', until: () => new Date(Date.now() + HOUR_MS).toISOString() },
  { key: 'eight-hours', label: 'For 8 hours', until: () => new Date(Date.now() + 8 * HOUR_MS).toISOString() },
  { key: 'tomorrow', label: 'Until tomorrow morning', until: () => tomorrowMorning().toISOString() },
  { key: 'always', label: 'Until I turn it back on', until: () => MUTED_FOREVER },
]

const NOTIFY_CHOICES = [
  { level: null, label: 'Your default' },
  { level: NotificationLevel.all, label: 'Every message' },
  { level: NotificationLevel.mentions, label: 'Mentions only' },
  { level: NotificationLevel.none, label: 'Nothing' },
]

// A room's long-press sheet: its name, then mark read, pin, mute, what to be told about, and hide
const RoomActionsSheet = ({ room, onClose }: Props) => {
  const theme = useTheme()
  const actions = useRoomActions()
  const [page, setPage] = useState<'main' | 'mute' | 'notify'>('main')
  // Each room's sheet opens on its main page, even if the last one went away while on another
  const [pageRoomId, setPageRoomId] = useState(room?.room_id)
  if (room && room.room_id !== pageRoomId) {
    setPageRoomId(room.room_id)
    setPage('main')
  }

  const handleClose = () => {
    setPage('main')
    onClose()
  }

  const run = (action: () => void) => () => {
    action()
    handleClose()
  }

  const renderPage = (shown: RoomListRow) => {
    if (page === 'mute') {
      return MUTE_CHOICES.map((choice) => (
        <SheetAction
          key={choice.key}
          testID={`room-mute-${choice.key}`}
          icon='notifications-off-outline'
          label={choice.label}
          onPress={run(() => {
            actions.muteUntil(shown, choice.until())
          })}
        />
      ))
    }

    if (page === 'notify') {
      return NOTIFY_CHOICES.map((choice) => (
        <SheetAction
          key={choice.label}
          icon={shown.notification_level === choice.level ? 'checkmark' : 'ellipse-outline'}
          label={choice.label}
          onPress={run(() => {
            actions.setNotificationLevel(shown, choice.level)
          })}
        />
      ))
    }

    const now = new Date()
    const isMuted = isMutedAt(shown, now)
    return (
      <>
        {hasUnread(shown) ? (
          <SheetAction
            testID='room-action-read'
            icon='mail-open-outline'
            label='Mark as read'
            onPress={run(() => {
              actions.markRead(shown)
            })}
          />
        ) : (
          <SheetAction
            testID='room-action-unread'
            icon='mail-unread-outline'
            label='Mark as unread'
            onPress={run(() => {
              actions.markUnread(shown)
            })}
          />
        )}
        <SheetAction
          testID='room-action-pin'
          icon='pin-outline'
          label={shown.pinned ? 'Unpin' : 'Pin to the top'}
          onPress={run(() => {
            actions.setPinned(shown, !shown.pinned)
          })}
        />
        {isMuted ? (
          <SheetAction
            testID='room-action-unmute'
            icon='notifications-outline'
            label={`Unmute · ${mutedText(shown.muted_until ?? '', now)}`}
            onPress={run(() => {
              actions.muteUntil(shown, null)
            })}
          />
        ) : (
          <SheetAction
            testID='room-action-mute'
            icon='notifications-off-outline'
            label='Mute…'
            onPress={() => {
              setPage('mute')
            }}
          />
        )}
        <SheetAction
          testID='room-action-notify'
          icon='options-outline'
          label='Notify me about…'
          onPress={() => {
            setPage('notify')
          }}
        />
        <SheetAction
          testID='room-action-hide'
          icon='eye-off-outline'
          label={shown.hidden ? 'Show in my list' : 'Hide from my list'}
          destructive={!shown.hidden}
          onPress={run(() => {
            actions.setHidden(shown, !shown.hidden)
          })}
        />
      </>
    )
  }

  const titles = { main: room?.name, mute: 'Mute notifications', notify: 'Notify me about' }

  return (
    <Sheet visible={room !== null} onClose={handleClose}>
      {room && (
        <>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {titles[page]}
          </Text>
          {renderPage(room)}
        </>
      )}
    </Sheet>
  )
}

export default RoomActionsSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 6 },
})
