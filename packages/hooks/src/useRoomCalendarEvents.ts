import { calendarEventOf } from '@jalwa/client/calendarEvents'
import selectRoomCalendarEvents from '@jalwa/client/queries/selectRoomCalendarEvents'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// A room's events by message, kept live
const useRoomCalendarEvents = (roomId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectRoomCalendarEvents(db, { roomId }))
  return useMemo(() => new Map(data.map((row) => [row.message_id, calendarEventOf(row)])), [data])
}

export default useRoomCalendarEvents
