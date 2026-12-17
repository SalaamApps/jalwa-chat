import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { useEffect, useState } from 'react'

import request from '../api/request.ts'

/**
 * Names of everyone in a workspace, by id, read from the backend for someone who may list it; null until then, and for
 * anyone else, who picks from the people the browser has synced.
 */
const useWorkspaceNames = (workspaceId: string, { canList }: { canList: boolean }) => {
  const [namesById, setNamesById] = useState<Map<string, string> | null>(null)

  useEffect(() => {
    if (!canList) return
    let isCurrent = true
    request<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`).then(
      ({ members }) => {
        if (isCurrent) setNamesById(new Map(members.map((member) => [member.id, member.name ?? 'Someone'])))
      },
      // The people this browser knows still show
      (error: unknown) => {
        console.error('[ROOM] Could not list the workspace’s people', error)
      },
    )
    return () => {
      isCurrent = false
    }
  }, [canList, workspaceId])

  return namesById
}

export default useWorkspaceNames
