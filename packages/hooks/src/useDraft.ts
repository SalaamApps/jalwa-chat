import selectDraft from '@jalwa/client/queries/selectDraft'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's unsent draft in a room, kept live: null until it is read, then the text, empty for none
const useDraft = (roomId: string) => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectDraft(db, { roomId }))
  if (isLoading) return null
  // useQuery keeps the last room's rows while the new query runs
  return data.find((row) => row.room_id === roomId)?.content ?? ''
}

export default useDraft
