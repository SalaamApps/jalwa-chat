import selectWaitingReminders from '@jalwa/client/queries/selectWaitingReminders'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/** The times of the person's reminders not yet done, kept live, reading only their saved messages. */
const useWaitingReminders = () => {
  const db = useClientDatabase()
  return useQuery(selectWaitingReminders(db)).data
}

export default useWaitingReminders
