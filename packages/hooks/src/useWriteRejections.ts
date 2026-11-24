import selectWriteRejections from '@jalwa/client/queries/selectWriteRejections'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's writes the backend refused, the latest first, kept live. Clear one with dismissWriteRejection.
const useWriteRejections = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectWriteRejections(db))
  return { rejections: data, isLoading, error }
}

export default useWriteRejections
