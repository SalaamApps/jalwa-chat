import selectMessage from '@jalwa/client/queries/selectMessage'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// One message by its id, such as one a link points to, kept live. Null while loading or when the device does not hold it.
const useMessage = (messageId: string | null) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectMessage(db, { messageId: messageId ?? '' }))
  // useQuery keeps the last message's row while a new one loads
  return { message: data.find((row) => row.id === messageId) ?? null, isLoading, error }
}

export default useMessage
