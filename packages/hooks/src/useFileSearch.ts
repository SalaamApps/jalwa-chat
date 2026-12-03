import selectFileSearch, { type FileSearchRow } from '@jalwa/client/fileSearch'
import { type MessageSearch, POWERSYNC_MESSAGES } from '@jalwa/client/messageSearch'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// Asks for nothing while there is nothing to search for
const NOTHING = 'SELECT NULL WHERE 0'
const NO_ROWS: FileSearchRow[] = []

/** Files in a workspace that match a search and its filters, kept live, as useMessageSearch does for messages. */
const useFileSearch = (search: MessageSearch | null) => {
  const db = useClientDatabase()
  const compiled = search && selectFileSearch(search, { table: POWERSYNC_MESSAGES.table }).compile(db)
  const { data, isLoading, fetchReason, error } = useQuery<FileSearchRow>(compiled?.sql ?? NOTHING, [
    ...(compiled?.parameters ?? []),
  ])
  return {
    results: search ? data : NO_ROWS,
    isLoading: search !== null && (isLoading || fetchReason === 'settings-changed'),
    error,
  }
}

export default useFileSearch
