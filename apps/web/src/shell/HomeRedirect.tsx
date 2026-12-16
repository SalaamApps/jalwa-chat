import { Navigate } from '@tanstack/react-router'

import { useSession } from '../auth/SessionContext.tsx'
import { readLastWorkspaceId } from './lastWorkspace.ts'

// The workspace last open, else the first, else the start page for someone in none
const HomeRedirect = () => {
  const { me } = useSession()
  if (!me) return null

  const lastWorkspaceId = readLastWorkspaceId(me.user.id)
  const workspace = me.workspaces.find(($workspace) => $workspace.id === lastWorkspaceId) ?? me.workspaces[0]
  if (!workspace) return <Navigate to='/start' replace />

  return <Navigate to='/w/$workspaceId' params={{ workspaceId: workspace.id }} replace />
}

export default HomeRedirect
