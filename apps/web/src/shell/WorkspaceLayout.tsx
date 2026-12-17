import useActor from '@jalwa/hooks/useActor'
import useMarkReceived from '@jalwa/hooks/useMarkReceived'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import { Navigate, Outlet, useMatchRoute, useParams, useRouterState } from '@tanstack/react-router'
import { cn } from 'cn'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { type Me, useSession } from '../auth/SessionContext.tsx'
import { ConfirmProvider } from '../components/ConfirmContext.tsx'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.tsx'
import useIsPhone from '../components/useIsPhone.ts'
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
  const matchRoute = useMatchRoute()
  const workspace = me.workspaces.find(($workspace) => $workspace.id === workspaceId)
  useUnreadTitle(me.user.id)
  useMarkReceived(me.user.id)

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

  // On a phone-sized screen the sidebar is the workspace's first page, and opens over the others from their menu button
  const isPhone = useIsPhone()
  const [isMenuOpen, setMenuOpen] = useState(false)
  const menuOpener = useRef<HTMLElement | null>(null)
  // Whether the link that closed the menu leads to another page, whose own menu button replaces the opener
  const isLeavingPage = useRef(false)
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const isHome = Boolean(matchRoute({ to: '/w/$workspaceId' }))
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])
  // A window widened past phone size shows the sidebar itself, so a menu left open would only block the page
  if (isMenuOpen && !isPhone) setMenuOpen(false)

  const openMenu = useCallback((opener: HTMLElement) => {
    menuOpener.current = opener
    isLeavingPage.current = false
    setMenuOpen(true)
  }, [])
  const value = useMemo(() => workspace && { me, actor, workspace, openMenu }, [me, actor, workspace, openMenu])

  // Left, removed, or a mistyped address
  if (!value) return <Navigate to='/' replace />

  return (
    <WorkspaceContext value={value}>
      <ConfirmProvider>
        <div className='flex h-dvh'>
          {/* Mounted only where it shows, so a phone doesn't run its live queries twice beside the menu's */}
          {(isHome || !isPhone) && <Sidebar className={isHome ? 'w-full md:w-72' : undefined} />}
          <RoomSwitcher userId={me.user.id} workspaceId={value.workspace.id} />
          <main tabIndex={-1} className={cn('flex min-w-0 flex-1 flex-col outline-none', isHome && 'max-md:hidden')}>
            <Outlet />
          </main>
        </div>
        <Dialog open={isMenuOpen} onOpenChange={setMenuOpen}>
          <DialogContent
            showCloseButton={false}
            className='top-0 left-0 flex h-dvh w-[85vw] max-w-80 translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 ring-0 sm:max-w-80 md:hidden'
            // A link to the page already open changes no address, yet the person expects to see that page
            onClickCapture={(event) => {
              const link = event.target instanceof Element ? event.target.closest('a') : null
              if (!link) return
              isLeavingPage.current = link.pathname !== window.location.pathname
              setMenuOpen(false)
            }}
            // Following a link to another page, focus goes to that page. The menu can close before the router has
            // changed page, while the old page's menu button, about to go, is still there.
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              if (!isLeavingPage.current && menuOpener.current?.isConnected) menuOpener.current.focus()
              else document.querySelector<HTMLElement>('main')?.focus()
            }}
          >
            <DialogTitle className='sr-only'>Menu</DialogTitle>
            <DialogDescription className='sr-only'>Rooms, pages and accounts</DialogDescription>
            <Sidebar className='min-h-0 w-full min-w-0 flex-1 border-r-0' />
          </DialogContent>
        </Dialog>
      </ConfirmProvider>
    </WorkspaceContext>
  )
}

export default WorkspaceLayout
