import usePreferences from '@jalwa/hooks/usePreferences'
import { useCallback } from 'react'

import { reminderTimes } from '../components/dateTime.ts'

/** The reminder sheet's chips, with tomorrow's as the person's quiet hours end. */
const useReminderTimes = () => {
  const { preferences } = usePreferences()
  const start = preferences?.quiet_hours_start ?? null
  const end = preferences?.quiet_hours_end ?? null
  return useCallback((now: Date) => reminderTimes(now, { start, end }), [start, end])
}

export default useReminderTimes
