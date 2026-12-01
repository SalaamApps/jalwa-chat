import selectTaggedMessages, { tagsSuggestedFrom } from '@jalwa/client/queries/selectTaggedMessages'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// Asks for nothing while no tag is being typed
const NOTHING = 'SELECT NULL WHERE 0'

/**
 * The workspace's tags that start with what is typed after a #, the most recently used first, kept live. Empty while
 * `tagStart` is null, as when no tag is being typed.
 */
const useTagSuggestions = (workspaceId: string, tagStart: string | null) => {
  const db = useClientDatabase()
  const compiled = useMemo(
    () => selectTaggedMessages(db, { workspaceId, tagStart: tagStart ?? '' }).compile(),
    [db, workspaceId, tagStart],
  )
  const { data } = useQuery<{ content: string | null }>(
    tagStart === null ? NOTHING : compiled.sql,
    tagStart === null ? [] : [...compiled.parameters],
  )
  return useMemo(
    () =>
      tagStart === null
        ? []
        : tagsSuggestedFrom(
            data.map((row) => row.content),
            tagStart,
          ),
    [data, tagStart],
  )
}

export default useTagSuggestions
