import useTasksWaitingCount from '@jalwa/hooks/useTasksWaitingCount'

import type { TabKey } from './tabs.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// The number on each tab: rooms with something unread, and tasks waiting on the person, in the open workspace
const useTabBadges = (): Partial<Record<TabKey, number>> => {
  const { session } = useSession()
  const { workspace, unread } = useWorkspace()
  const tasks = useTasksWaitingCount({ userId: session?.userId ?? '', workspaceId: workspace.id })

  return { index: unread.get(workspace.id)?.unreadRooms ?? 0, tasks }
}

export default useTabBadges
