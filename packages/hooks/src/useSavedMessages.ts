import selectSavedMessages from '@jalwa/client/queries/selectSavedMessages'
import { SavedSort } from '@jalwa/shared/preferences'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The messages the person saved, the latest saved first unless asked otherwise, with any reminder, kept live.
 * savedByMessage marks them in a timeline.
 */
const useSavedMessages = ({ sort = SavedSort.newest }: { sort?: SavedSort } = {}) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectSavedMessages(db, sort))
  const savedByMessage = useMemo(() => new Map(data.map((saved) => [saved.message_id, saved])), [data])
  return { saved: data, savedByMessage, isLoading, error }
}

export default useSavedMessages
