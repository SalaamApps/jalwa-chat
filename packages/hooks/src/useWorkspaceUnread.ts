import selectWorkspaceUnread from '@jalwa/client/queries/selectWorkspaceUnread'
import workspaceUnreadOf from '@jalwa/client/workspaceUnreadOf'
import { useQuery } from '@powersync/react'
import { useEffect, useMemo, useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'

export type { WorkspaceUnread } from '@jalwa/client/workspaceUnreadOf'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Each of the person's workspaces by id, with how many rooms have something unread and whether a mention waits, kept
 * live. A workspace with nothing unread is missing. Sums again when a mute runs out.
 */
const useWorkspaceUnread = (userId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectWorkspaceUnread(db, { userId }))
  const [now, setNow] = useState(() => new Date())
  const { byWorkspace, nextMuteEnd } = useMemo(() => workspaceUnreadOf(data, now), [data, now])

  useEffect(() => {
    if (!nextMuteEnd) return
    const timer = setTimeout(
      () => {
        setNow(new Date())
      },
      // A longer delay than setTimeout can hold (about 24 days) would fire at once, so it waits the most it can
      Math.min(nextMuteEnd.getTime() - Date.now(), MAX_TIMEOUT_MS),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [nextMuteEnd])

  return byWorkspace
}

export default useWorkspaceUnread
