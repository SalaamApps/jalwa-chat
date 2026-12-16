import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'

import type { Invite, WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { useSession } from '../auth/SessionContext.tsx'

/**
 * The workspace's people and waiting invites, for admins, read over HTTP as they're not synced. Read again each time
 * the screen comes back into view, so a change made on a person's screen shows on the list. Only the latest answer
 * counts, so a slow one can't land over a newer one.
 */
const useWorkspaceMembers = (workspaceId: string, { withInvites = false } = {}) => {
  const { request } = useSession()
  const [members, setMembers] = useState<WorkspaceMember[] | null>(null)
  const [invites, setInvites] = useState<Invite[]>([])
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  // Another workspace's people never show while this one's load
  const [shownWorkspaceId, setShownWorkspaceId] = useState(workspaceId)
  if (shownWorkspaceId !== workspaceId) {
    setShownWorkspaceId(workspaceId)
    setMembers(null)
    setInvites([])
  }

  const reload = useCallback(async () => {
    const asked = ++latest.current
    try {
      const [loaded, waiting] = await Promise.all([
        request<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`),
        withInvites ? request<{ invites: Invite[] }>(`/workspaces/${workspaceId}/invites`) : null,
      ])
      if (asked !== latest.current) return
      setMembers(loaded.members)
      setInvites(waiting?.invites ?? [])
      setError(null)
    } catch (caught) {
      if (asked !== latest.current) return
      setError(caught instanceof Error ? caught.message : 'Couldn’t load the people. Try again.')
    }
  }, [request, workspaceId, withInvites])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  return { members, invites, error, reload }
}

export default useWorkspaceMembers
