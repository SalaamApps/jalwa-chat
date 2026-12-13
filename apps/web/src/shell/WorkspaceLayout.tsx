import useActor from '@jalwa/hooks/useActor'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import { Navigate, Outlet, useParams } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'

import { type Me, useSession } from '../auth/SessionContext.tsx'
import { ConfirmProvider } from '../components/ConfirmContext.tsx'
import { writeLastWorkspaceId } from './lastWorkspace.ts'
import RoomSwitcher from './RoomSwitcher.tsx'
import Sidebar from './Sidebar.tsx'
import useUnreadTitle from './useUnreadTitle.ts'
import { WorkspaceContext } from './WorkspaceContext.tsx'

// The workspace named in the address: the sidebar beside the page open in it
const WorkspaceLayout = () => {
  const { workspaceId } = useParams({ from: '/_app/w/$workspaceId' })
  const { reloadMe } = useSession()
  const me = useSession().me as Me
  const actor = useActor(me.user.id)
  const workspace = me.workspaces.find(($workspace) => $workspace.id === workspaceId)
  useUnreadTitle(me.user.id)

  // Names of organisations and workspaces never sync, so read them again whenever the memberships change
  const membershipKey = useMembershipKey(me.user.id)
  useEffect(() => {
    if (!membershipKey) return
    // A session that ended or locked meanwhile is handled where requests are made
    reloadMe().catch((error: unknown) => {
      console.error('[SESSION] Could not read who is signed in', error)
    })
  }, [membershipKey, reloadMe])

  useEffect(() => {
    if (workspace) writeLastWorkspaceId(me.user.id, workspace.id)
  }, [me.user.id, workspace])

  const value = useMemo(() => workspace && { me, actor, workspace }, [me, actor, workspace])

  // Left, removed, or a mistyped address
  if (!value) return <Navigate to='/' replace />

  return (
    <WorkspaceContext value={value}>
      <ConfirmProvider>
        <div className='flex h-dvh'>
          <Sidebar />
          <RoomSwitcher userId={me.user.id} workspaceId={value.workspace.id} />
          <main className='flex min-w-0 flex-1 flex-col'>
            <Outlet />
          </main>
        </div>
      </ConfirmProvider>
    </WorkspaceContext>
  )
}

export default WorkspaceLayout
