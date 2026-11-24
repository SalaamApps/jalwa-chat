import { selectOrganisationMemberships, selectWorkspaceMemberships } from '@jalwa/client/queries/selectMemberships'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * A key that changes when the person joins or leaves an organisation or workspace, kept live, for reloading what the
 * backend says about them, such as their workspaces' names.
 */
const useMembershipKey = (userId: string) => {
  const db = useClientDatabase()
  const { data: organisations } = useQuery(selectOrganisationMemberships(db, { userId }))
  const { data: workspaces } = useQuery(selectWorkspaceMemberships(db, { userId }))
  return [...organisations, ...workspaces].map((row) => row.id).join()
}

export default useMembershipKey
