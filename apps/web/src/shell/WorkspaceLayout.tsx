import useActor from '@jalwa/hooks/useActor'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import { Navigate, Outlet, useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'

import { type Me, useSession } from '../auth/SessionContext.tsx'
import { ConfirmProvider } from '../components/ConfirmContext.tsx'
import { NavigationContext, type Place } from '../screens/NavigationContext.tsx'
import { writeLastWorkspaceId } from './lastWorkspace.ts'
import RoomSwitcher from './RoomSwitcher.tsx'
import Sidebar from './Sidebar.tsx'
import useUnreadTitle from './useUnreadTitle.ts'

// The workspace named in the address: the sidebar beside the page open in it
const WorkspaceLayout = () => {
  const { workspaceId } = useParams({ from: '/_app/w/$workspaceId' })
  const { reloadMe } = useSession()
  const me = useSession().me as Me
  const actor = useActor(me.user.id)
  const navigate = useNavigate()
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

  // The test client's screens move with go() until each is replaced
  const navigation = useMemo(
    () =>
      workspace && {
        me,
        actor,
        workspace,
        go: (place: Place) => {
          const params = { workspaceId: place.kind === 'room' ? (place.workspaceId ?? workspace.id) : workspace.id }
          if (place.kind === 'room') {
            void navigate({
              to: '/w/$workspaceId/rooms/$roomId',
              params: { ...params, roomId: place.roomId },
              search: { message: place.messageId },
            })
          } else {
            void navigate({ to: '/w/$workspaceId', params })
          }
        },
      },
    [me, actor, workspace, navigate],
  )

  // Left, removed, or a mistyped address
  if (!navigation) return <Navigate to='/' replace />

  return (
    <NavigationContext value={navigation}>
      <ConfirmProvider>
        <div className='flex h-dvh'>
          <Sidebar />
          <RoomSwitcher userId={me.user.id} workspaceId={navigation.workspace.id} />
          <main className='flex min-w-0 flex-1 flex-col'>
            <Outlet />
          </main>
        </div>
      </ConfirmProvider>
    </NavigationContext>
  )
}

export default WorkspaceLayout
