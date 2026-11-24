import selectScheduledMessages from '@jalwa/client/queries/selectScheduledMessages'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's messages waiting to be sent, the soonest first, kept live
const useScheduledMessages = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectScheduledMessages(db))
  return { scheduled: data, isLoading, error }
}

export default useScheduledMessages
