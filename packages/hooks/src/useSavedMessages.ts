import selectSavedMessages from '@jalwa/client/queries/selectSavedMessages'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * The messages the person saved, the latest saved first, with any reminder, kept live. savedByMessage marks them in a
 * timeline.
 */
const useSavedMessages = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectSavedMessages(db))
  const savedByMessage = useMemo(() => new Map(data.map((saved) => [saved.message_id, saved])), [data])
  return { saved: data, savedByMessage, isLoading, error }
}

export default useSavedMessages
