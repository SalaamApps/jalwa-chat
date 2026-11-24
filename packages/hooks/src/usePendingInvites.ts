import selectPendingInvites from '@jalwa/client/queries/selectPendingInvites'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The invites waiting on the person, the soonest to expire first, kept live
const usePendingInvites = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectPendingInvites(db))
  return { invites: data, isLoading, error }
}

export default usePendingInvites
