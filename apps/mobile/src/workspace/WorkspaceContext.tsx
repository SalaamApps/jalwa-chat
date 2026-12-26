import useActor from '@jalwa/hooks/useActor'
import useWorkspaceUnread, { type WorkspaceUnread } from '@jalwa/hooks/useWorkspaceUnread'
import * as SecureStore from 'expo-secure-store'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import { rememberUnreadRooms, usePushState } from '../notifications/pushState.ts'

export type Workspace = {
  id: string
  name: string
  organisationId: string
  organisationName: string
  // The role's name as /me gives it, empty until /me answers
  role: string
}

type WorkspaceContextValue = {
  workspace: Workspace
  // Every workspace the person is in, by organisation then name
  workspaces: Workspace[]
  setWorkspaceId: (workspaceId: string) => void
  // What waits unread in each workspace, by id; one with nothing unread is missing
  unread: Map<string, WorkspaceUnread>
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

const keyNameOf = (userId: string) => `jalwa.workspace.${userId}`

/**
 * The workspace the room list and the tabs show, one at a time, as rooms belong to a workspace. Remembered for each
 * account on the phone. Which workspaces the person is in comes from synced rows; their names from `GET /me`.
 */
export const WorkspaceProvider = ({ userId, children }: { userId: string; children: ReactNode }) => {
  const { me } = useSession()
  const actor = useActor(userId)
  const { byWorkspace: unread, roomIds: unreadRoomIds, isLoading: isUnreadLoading } = useWorkspaceUnread(userId)
  const pushedRoomIds = usePushState().unreadRoomIds[userId]
  // Undefined until read, so the first workspace doesn't show for a moment before the remembered one
  const [chosenId, setChosenId] = useState<string | null>()

  useEffect(() => {
    const load = async () => {
      setChosenId(await SecureStore.getItemAsync(keyNameOf(userId)))
    }
    load().catch((error: unknown) => {
      console.warn('[WORKSPACE] Could not read the last workspace', error)
      setChosenId(null)
    })
  }, [userId])

  // For the app's icon, and the account switcher, which shows it while this account is closed. Again whenever a push
  // has added a room, as the database's count is the true one: a message read on another phone is no longer unread
  useEffect(() => {
    if (!isUnreadLoading) rememberUnreadRooms(userId, unreadRoomIds)
  }, [userId, unreadRoomIds, isUnreadLoading, pushedRoomIds])

  const workspaces = useMemo(() => {
    const organisationNames = new Map(me?.organisations.map((organisation) => [organisation.id, organisation.name]))
    const named = new Map(me?.workspaces.map((workspace) => [workspace.id, workspace]))
    // A workspace joined since /me was last read still shows, with its name once /me answers
    return [...actor.workspaces.entries()]
      .map(([id, membership]): Workspace => ({
        id,
        name: named.get(id)?.name ?? 'Workspace',
        organisationId: membership.organisationId,
        organisationName: organisationNames.get(membership.organisationId) ?? '',
        role: named.get(id)?.role_name ?? named.get(id)?.role ?? '',
      }))
      .sort(
        (first, second) =>
          first.organisationName.localeCompare(second.organisationName) || first.name.localeCompare(second.name),
      )
  }, [me, actor.workspaces])

  const setWorkspaceId = useCallback(
    (workspaceId: string) => {
      setChosenId(workspaceId)
      SecureStore.setItemAsync(keyNameOf(userId), workspaceId).catch((error: unknown) => {
        console.warn('[WORKSPACE] Could not remember the workspace', error)
      })
    },
    [userId],
  )

  const workspace = workspaces.find(($workspace) => $workspace.id === chosenId) ?? workspaces[0]
  const value = useMemo(
    () => workspace && { workspace, workspaces, setWorkspaceId, unread },
    [workspace, workspaces, setWorkspaceId, unread],
  )

  // The start screens make sure there is a workspace before the app opens
  if (chosenId === undefined || !value) return null

  return <WorkspaceContext value={value}>{children}</WorkspaceContext>
}

export const useWorkspace = () => {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace needs a WorkspaceProvider')
  return value
}
