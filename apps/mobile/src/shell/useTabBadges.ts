import useTasksWaitingCount from '@jalwa/hooks/useTasksWaitingCount'
import useWorkspaceUnread from '@jalwa/hooks/useWorkspaceUnread'

import type { TabKey } from './tabs.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// The number on each tab: rooms with something unread, and tasks waiting on the person, in the open workspace
const useTabBadges = (): Partial<Record<TabKey, number>> => {
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const unread = useWorkspaceUnread(userId)
  const tasks = useTasksWaitingCount({ userId, workspaceId: workspace.id })

  return { index: unread.get(workspace.id)?.unreadRooms ?? 0, tasks }
}

export default useTabBadges
