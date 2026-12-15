import selectDraft from '@jalwa/client/queries/selectDraft'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

export type Draft = { content: string; quote: string | null; files: string | null; voice: string | null }

const NO_DRAFT: Draft = { content: '', quote: null, files: null, voice: null }

// The person's unsent draft in a room, kept live: null until it is read, then its text and the app's JSON for the rest
const useDraft = (roomId: string): Draft | null => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectDraft(db, { roomId }))
  if (isLoading) return null
  // useQuery keeps the last room's rows while the new query runs
  const row = data.find(($row) => $row.room_id === roomId)
  if (!row) return NO_DRAFT
  return { content: row.content ?? '', quote: row.quote, files: row.files, voice: row.voice }
}

export default useDraft
