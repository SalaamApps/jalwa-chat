import { selectOrganisationMemberships } from '@jalwa/client/queries/selectMemberships'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * Whether the person's account is one an organisation made and manages, such as a child's, kept live. False while
 * loading, so check isLoading before acting on false.
 */
const useIsManagedAccount = (userId: string) => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectOrganisationMemberships(db, { userId }))
  return { isManaged: data.some((row) => Boolean(row.managed)), isLoading }
}

export default useIsManagedAccount
