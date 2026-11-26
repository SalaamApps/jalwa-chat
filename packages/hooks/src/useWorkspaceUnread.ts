import selectWorkspaceUnread from '@jalwa/client/queries/selectWorkspaceUnread'
import workspaceUnreadOf from '@jalwa/client/workspaceUnreadOf'
import { useQuery } from '@powersync/react'
import { useCallback, useMemo, useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'
import useCallAt from './useCallAt.ts'

export type { WorkspaceUnread } from '@jalwa/client/workspaceUnreadOf'

/**
 * Each of the person's workspaces by id, with how many rooms have something unread and whether a mention waits, kept
 * live. A workspace with nothing unread is missing. Sums again when a mute runs out. Also the ids of those rooms, and
 * whether the first count is still loading, while which there seems to be nothing unread.
 */
const useWorkspaceUnread = (userId: string) => {
  const db = useClientDatabase()
  const { data, isLoading } = useQuery(selectWorkspaceUnread(db, { userId }))
  const [now, setNow] = useState(() => new Date())
  const unread = useMemo(() => workspaceUnreadOf(data, now), [data, now])
  useCallAt(
    unread.nextMuteEnd,
    useCallback(() => {
      setNow(new Date())
    }, []),
  )

  return { byWorkspace: unread.byWorkspace, roomIds: unread.roomIds, isLoading }
}

export default useWorkspaceUnread
