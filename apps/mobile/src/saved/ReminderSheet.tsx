import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import setReminder from '@jalwa/client/writes/setReminder'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'

import { useSession } from '../auth/SessionContext.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useReminderTimes from './useReminderTimes.ts'

const logFailure = (error: unknown) => {
  console.error('[SAVED] Could not change the reminder', error)
}

/**
 * Sets or moves a reminder, or deletes it, from a long-press in the Reminders or Saved tab. A reminder is not saved
 * apart from its time, so deleting it takes the message out of both tabs.
 */
const ReminderSheet = ({ saved, onClose }: { saved: SavedMessageRow | null; onClose: () => void }) => {
  const db = useClientDatabase()
  const { session } = useSession()
  const remindAt = saved?.remind_at ? new Date(saved.remind_at) : null
  const suggestions = useReminderTimes()

  return (
    <DateTimeSheet
      visible={saved !== null}
      title={remindAt ? 'Change the reminder' : 'Remind me'}
      verb='Remind me'
      initial={remindAt && remindAt > new Date() ? remindAt : undefined}
      suggestions={suggestions}
      onPick={(time) => {
        if (saved) setReminder(db, saved.id, time.toISOString()).catch(logFailure)
        onClose()
      }}
      onClose={onClose}
      footer={
        remindAt && (
          <SheetAction
            testID='reminder-remove'
            icon='trash-outline'
            label='Delete the reminder'
            destructive
            onPress={() => {
              if (saved && session) {
                unsaveMessage(db, { messageId: saved.message_id, userId: session.userId }).catch(logFailure)
              }
              onClose()
            }}
          />
        )
      }
    />
  )
}

export default ReminderSheet
