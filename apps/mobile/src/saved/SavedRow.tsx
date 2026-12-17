import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import savedTextOf, { isGone } from '@jalwa/client/savedTextOf'
import saveMessage from '@jalwa/client/writes/saveMessage'
import setReminder from '@jalwa/client/writes/setReminder'
import setSavedMessageDone from '@jalwa/client/writes/setSavedMessageDone'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { memo } from 'react'

import {
  daysFrom,
  formatClock,
  formatShortWhen,
  formatWhen,
  inAnHour,
  nextMondayMorning,
  tomorrowMorning,
} from '@jalwa/client/dateTime'
import ListItem, { toneOf } from '../components/ListItem.tsx'
import SwipeRow, { type SwipeAction } from '../components/SwipeRow.tsx'
import formatListTime from '@jalwa/client/formatListTime'
import { useOpenRoom } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[SAVED] Could not ${what}`, error)
}

type Props = {
  saved: SavedMessageRow
  // The Reminders tab shows the reminder's time and snoozes; the Saved tab shows when it was saved and unsaves
  mode: 'reminder' | 'saved'
  userId: string
  // Names in the open workspace; a message from another says which workspace instead
  workspaceId: string
  nameOf: (userId: string) => string
  workspaceNameOf: (workspaceId: string) => string
  now: Date
  onChangeReminder: (saved: SavedMessageRow) => void
  offerUndo: (text: string, onUndo: () => void) => void
}

/**
 * A saved message in the Reminders or Saved tab. Tap to go to it in its room. In Reminders, swipe right for Done and
 * left to snooze; in Saved, swipe left to unsave. Long-press either to set or change its reminder.
 */
const SavedRow = memo(
  ({ saved, mode, userId, workspaceId, nameOf, workspaceNameOf, now, onChangeReminder, offerUndo }: Props) => {
    const theme = useTheme()
    const db = useClientDatabase()
    const openRoom = useOpenRoom()
    const text = savedTextOf(saved, nameOf)
    const remindAt = saved.remind_at ? new Date(saved.remind_at) : null
    const isDone = Boolean(saved.completed_at)

    let from = ''
    if (saved.workspace_id && saved.workspace_id !== workspaceId) from = ` · ${workspaceNameOf(saved.workspace_id)}`
    else if (saved.author_user_id) from = ` · ${saved.author_user_id === userId ? 'You' : nameOf(saved.author_user_id)}`
    const meta = saved.room_name ? `${saved.room_name}${from}` : 'A room no longer on this device'

    let when: string | null = formatListTime(new Date(saved.saved_at), now)
    let status: string | null = remindAt && `Reminder ${formatWhen(remindAt, now)}${isDone ? ' · Done' : ''}`
    if (mode === 'reminder' && remindAt) {
      // Today's and later days' reminders sit under their day's heading, so they need only the time
      when = !isDone && daysFrom(now, remindAt) >= 0 ? formatClock(remindAt) : formatShortWhen(remindAt, now)
      status = null
    }

    const tone = toneOf(mode === 'reminder' && !isDone, remindAt, now)
    // The time is taken when the button is pressed, as the screen may have been open for hours
    const snooze = (key: string, label: string, color: string, timeAfter: (now: Date) => Date): SwipeAction => ({
      key,
      label,
      icon: 'alarm-outline',
      color,
      onPress: () => {
        setReminder(db, saved.id, timeAfter(new Date()).toISOString()).catch(logFailure('snooze it'))
      },
    })
    const leftActions: SwipeAction[] =
      mode === 'reminder'
        ? [
            {
              key: isDone ? 'not-done' : 'done',
              label: isDone ? 'Not done' : 'Done',
              icon: isDone ? 'arrow-undo' : 'checkmark-circle',
              color: isDone ? '#868e96' : theme.accent,
              onPress: () => {
                setSavedMessageDone(db, saved.id, !isDone).catch(logFailure('mark it done'))
                if (isDone) return
                offerUndo('Marked done.', () => {
                  setSavedMessageDone(db, saved.id, false).catch(logFailure('undo done'))
                })
              },
            },
          ]
        : []
    const rightActions: SwipeAction[] =
      mode === 'reminder'
        ? [
            snooze('snooze-hour', '1 hour', '#f08c00', inAnHour),
            snooze('snooze-tomorrow', 'Tomorrow', '#e8590c', tomorrowMorning),
            snooze('snooze-week', 'Next week', '#868e96', nextMondayMorning),
          ]
        : [
            {
              key: 'unsave',
              label: 'Unsave',
              icon: 'bookmark-outline',
              color: theme.danger,
              onPress: () => {
                unsaveMessage(db, { messageId: saved.message_id, userId }).catch(logFailure('unsave it'))
                offerUndo('Unsaved.', () => {
                  saveMessage(db, {
                    messageId: saved.message_id,
                    roomId: saved.room_id,
                    userId,
                    remindAt: saved.remind_at,
                    savedAt: saved.saved_at,
                  }).catch(logFailure('save it again'))
                })
              },
            },
          ]

    return (
      <SwipeRow
        testID={`saved-row-${text}`}
        accessibilityLabel={[text, meta, when, tone === 'late' && 'Overdue', status].filter(Boolean).join('. ')}
        background={theme.background}
        leftActions={leftActions}
        rightActions={rightActions}
        onPress={() => {
          if (!saved.room_name) return
          openRoom(saved.room_id, {
            workspaceId: saved.workspace_id ?? undefined,
            place: isGone(saved)
              ? undefined
              : { messageId: saved.message_id, threadRootId: saved.thread_id, threadUserId: saved.thread_user_id },
          })
        }}
        onLongPress={() => {
          onChangeReminder(saved)
        }}
      >
        <ListItem meta={meta} when={when} tone={tone} text={text} status={status} />
      </SwipeRow>
    )
  },
)
SavedRow.displayName = 'SavedRow'

export default SavedRow
