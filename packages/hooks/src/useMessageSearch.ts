import {
  isMessageSearch,
  POWERSYNC_MESSAGES,
  type MessageSearch,
  type MessageSearchRow,
  selectMessageSearch,
} from '@jalwa/client/messageSearch'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// Asks for nothing while there is nothing to search for
const NOTHING = 'SELECT NULL WHERE 0'

/**
 * Messages in a workspace that match a search and its filters, kept live, the newest first. Empty until there are
 * words or a filter to search by.
 */
const useMessageSearch = (search: MessageSearch) => {
  const db = useClientDatabase()
  const { workspaceId, query, roomId, authorUserId, kind, roomLabelId } = search
  const compiled = useMemo(
    () =>
      selectMessageSearch(
        { workspaceId, query, roomId, authorUserId, kind, roomLabelId },
        POWERSYNC_MESSAGES.table,
      ).compile(db),
    [db, workspaceId, query, roomId, authorUserId, kind, roomLabelId],
  )
  const isSearch = isMessageSearch({ workspaceId, query, roomId, authorUserId, kind, roomLabelId })
  const { data, isLoading, error } = useQuery<MessageSearchRow>(
    isSearch ? compiled.sql : NOTHING,
    isSearch ? [...compiled.parameters] : [],
  )
  return { results: isSearch ? data : [], isLoading: isSearch && isLoading, error }
}

export default useMessageSearch
