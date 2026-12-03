import {
  type MessageSearch,
  type MessageSearchRow,
  POWERSYNC_MESSAGES,
  selectMessageSearch,
} from '@jalwa/client/messageSearch'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// Asks for nothing while there is nothing to search for
const NOTHING = 'SELECT NULL WHERE 0'
const NO_ROWS: MessageSearchRow[] = []

/**
 * Messages in a workspace that match a search and its filters, kept live, the newest first: its tasks, or everything
 * else. Empty while the search is null. The last search's results stay while the next one runs.
 */
const useMessageSearch = (search: MessageSearch | null, { areTasks = false } = {}) => {
  const db = useClientDatabase()
  const compiled = search && selectMessageSearch(search, { areTasks, table: POWERSYNC_MESSAGES.table }).compile(db)
  const { data, isLoading, fetchReason, error } = useQuery<MessageSearchRow>(compiled?.sql ?? NOTHING, [
    ...(compiled?.parameters ?? []),
  ])
  return {
    results: search ? data : NO_ROWS,
    isLoading: search !== null && (isLoading || fetchReason === 'settings-changed'),
    error,
  }
}

export default useMessageSearch
