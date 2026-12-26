import type { Role } from '@jalwa/client/workspaceMembers'
import { useEffect, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

// The organisation's roles, for choosing which to give someone. Read over HTTP, as they're not synced yet
const useWorkspaceRoles = (workspaceId: string) => {
  const { request } = useSession()
  const [roles, setRoles] = useState<Role[] | null>(null)

  useEffect(() => {
    let isCurrent = true
    request<{ roles: Role[] }>(`/workspaces/${workspaceId}/roles`)
      .then((loaded) => {
        if (isCurrent) setRoles(loaded.roles)
      })
      // Nothing to choose from; the screen offers what it can without them
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [request, workspaceId])

  return roles
}

export default useWorkspaceRoles
