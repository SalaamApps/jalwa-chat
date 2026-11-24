import selectUserProfile from '@jalwa/client/queries/selectUserProfile'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's own profile, kept live. Undefined until the row is on the device
const useUserProfile = (userId: string) => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectUserProfile(db, { userId }))
  return { profile: data[0], isLoading }
}

export default useUserProfile
