import type { Actor } from '@jalwa/shared/permissions/Actor'
import { createContext, useContext } from 'react'

import type { Me } from '../auth/SessionContext.tsx'

export type Workspace = Me['workspaces'][number]

type WorkspaceContextValue = {
  me: Me
  actor: Actor
  workspace: Workspace
  // Opens the sidebar over the page on a phone-sized screen, where it doesn't fit beside it
  // Given the button that opened it, as Safari doesn't focus a button that is clicked
  openMenu: (opener: HTMLElement) => void
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

/** Who is signed in, what they may do, and the workspace named in the address, for every page inside one. */
export const useWorkspace = () => {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace needs a WorkspaceContext')
  return value
}
