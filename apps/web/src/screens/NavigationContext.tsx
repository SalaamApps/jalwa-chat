import type { Actor } from '@jalwa/shared/permissions/Actor'
import { createContext, useContext } from 'react'

import type { Me } from '../auth/SessionContext.tsx'

export type Place =
  // A room in another workspace names it, and a link to one message names that too
  | { kind: 'room'; roomId: string; workspaceId?: string; messageId?: string }
  | { kind: 'saved' }
  | { kind: 'tasks' }
  | { kind: 'scheduled' }
  | { kind: 'settings' }
  | { kind: 'admin' }
  | { kind: 'organisation' }
  | { kind: 'start' }

export type Workspace = Me['workspaces'][number]

type NavigationContextValue = {
  me: Me
  actor: Actor
  workspace: Workspace
  go: (place: Place) => void
}

export const NavigationContext = createContext<NavigationContextValue | null>(null)

// Who is signed in and the workspace they are in, for the test client's screens until each is replaced
export const useNavigation = () => {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error('useNavigation needs a NavigationContext')
  return navigation
}
