import { selectOrganisationMemberships } from '@jalwa/client/queries/selectMemberships'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// Whether the person's account is one an organisation made and manages, such as a child's, kept live
const useIsManagedAccount = (userId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectOrganisationMemberships(db, { userId }))
  return data.some((row) => Boolean(row.managed))
}

export default useIsManagedAccount
