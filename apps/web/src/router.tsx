import { createRootRoute, createRoute, createRouter, Outlet, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { activeAccountOf, readAccounts } from './auth/accountStorage.ts'
import { Toaster } from './components/ui/sonner.tsx'
import { TooltipProvider } from './components/ui/tooltip.tsx'
import AdminScreen from './screens/admin/AdminScreen.tsx'
import OrganisationScreen from './screens/admin/OrganisationScreen.tsx'
import SavedScreen from './screens/personal/SavedScreen.tsx'
import ScheduledScreen from './screens/personal/ScheduledScreen.tsx'
import SettingsScreen from './screens/personal/SettingsScreen.tsx'
import TasksScreen from './screens/personal/TasksScreen.tsx'
import RoomScreen from './screens/room/RoomScreen.tsx'
import StartScreen from './screens/StartScreen.tsx'
import AddAccountPage from './shell/AddAccountPage.tsx'
import AppGate from './shell/AppGate.tsx'
import HomeRedirect from './shell/HomeRedirect.tsx'
import MessageLink from './shell/MessageLink.tsx'
import NotFound from './shell/NotFound.tsx'
import SignInPage from './shell/SignInPage.tsx'
import UpdateBanner from './shell/UpdateBanner.tsx'
import WorkspaceHome from './shell/WorkspaceHome.tsx'
import WorkspaceLayout from './shell/WorkspaceLayout.tsx'

const rootRoute = createRootRoute({
  component: () => (
    <TooltipProvider>
      <UpdateBanner />
      <Outlet />
      <Toaster />
    </TooltipProvider>
  ),
  notFoundComponent: NotFound,
})

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  // Where to go once signed in, such as a message link opened while signed out: a path here, never //another-site
  validateSearch: z.object({
    redirect: z
      .string()
      .regex(/^\/(?![/\\])/)
      .optional(),
  }),
  beforeLoad: ({ search }) => {
    if (activeAccountOf(readAccounts())) redirect({ to: search.redirect ?? '/', replace: true, throw: true })
  },
  component: SignInPage,
})

// Another account on this computer, from the account menu, the lock screen or a sign-in slip's QR, whose details
// follow the #. Signed out, it signs in the first
const addAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/add-account',
  component: AddAccountPage,
})

// Every page below needs someone signed in, with their database open. AppGate checks again when the token changes
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  beforeLoad: ({ location }) => {
    // The address after # stays behind, as a slip's password travels there
    const search = { redirect: location.pathname + location.searchStr }
    if (!activeAccountOf(readAccounts())) redirect({ to: '/sign-in', search, replace: true, throw: true })
  },
  component: AppGate,
})

const homeRoute = createRoute({ getParentRoute: () => appRoute, path: '/', component: HomeRedirect })

// For someone in no workspace yet: invites to accept, or an organisation of their own
const startRoute = createRoute({ getParentRoute: () => appRoute, path: '/start', component: StartScreen })

// Invite links open on the start page, which lists the invites waiting for the address signed in
const inviteRoute = createRoute({ getParentRoute: () => appRoute, path: '/invite', component: StartScreen })

const messageLinkRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/message/$roomId/$messageId',
  component: MessageLink,
})

const workspaceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/w/$workspaceId',
  component: WorkspaceLayout,
})

const workspaceHomeRoute = createRoute({ getParentRoute: () => workspaceRoute, path: '/', component: WorkspaceHome })

const RoomPage = () => {
  const { roomId } = roomRoute.useParams()
  const { message } = roomRoute.useSearch()
  return <RoomScreen key={roomId} roomId={roomId} messageId={message} />
}

const roomRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: 'rooms/$roomId',
  // A message to show, from a link to it
  validateSearch: z.object({ message: z.string().optional() }),
  component: RoomPage,
})

const tasksRoute = createRoute({ getParentRoute: () => workspaceRoute, path: 'tasks', component: TasksScreen })
const savedRoute = createRoute({ getParentRoute: () => workspaceRoute, path: 'saved', component: SavedScreen })
const scheduledRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: 'scheduled',
  component: ScheduledScreen,
})
const settingsRoute = createRoute({ getParentRoute: () => workspaceRoute, path: 'settings', component: SettingsScreen })

const manageRoute = createRoute({ getParentRoute: () => workspaceRoute, path: 'manage', component: AdminScreen })
const organisationRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: 'manage/organisation',
  component: OrganisationScreen,
})

const routeTree = rootRoute.addChildren([
  signInRoute,
  addAccountRoute,
  appRoute.addChildren([
    homeRoute,
    startRoute,
    inviteRoute,
    messageLinkRoute,
    workspaceRoute.addChildren([
      workspaceHomeRoute,
      roomRoute,
      tasksRoute,
      savedRoute,
      scheduledRoute,
      settingsRoute,
      manageRoute,
      organisationRoute,
    ]),
  ]),
])

const router = createRouter({ routeTree, defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- TanStack Router's types merge an interface
  interface Register {
    router: typeof router
  }
}

export default router
