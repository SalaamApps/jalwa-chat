import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import setReminder from '@jalwa/client/writes/setReminder'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'

import DateTimeSheet from '../components/DateTimeSheet.tsx'
import SheetAction from '../components/SheetAction.tsx'

const logFailure = (error: unknown) => {
  console.error('[SAVED] Could not change the reminder', error)
}

/** Sets, moves or takes off a saved message's reminder, from a long-press in the Reminders or Saved tab. */
const ReminderSheet = ({ saved, onClose }: { saved: SavedMessageRow | null; onClose: () => void }) => {
  const db = useClientDatabase()
  const remindAt = saved?.remind_at ? new Date(saved.remind_at) : null

  return (
    <DateTimeSheet
      visible={saved !== null}
      title={remindAt ? 'Change the reminder' : 'Remind me'}
      verb='Remind me'
      initial={remindAt && remindAt > new Date() ? remindAt : undefined}
      onPick={(time) => {
        if (saved) setReminder(db, saved.id, time.toISOString()).catch(logFailure)
        onClose()
      }}
      onClose={onClose}
      footer={
        remindAt && (
          <SheetAction
            testID='reminder-remove'
            icon='alarm-outline'
            label='Take the reminder off'
            destructive
            onPress={() => {
              if (saved) setReminder(db, saved.id, null).catch(logFailure)
              onClose()
            }}
          />
        )
      }
    />
  )
}

export default ReminderSheet
