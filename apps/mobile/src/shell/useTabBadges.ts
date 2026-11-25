import useTasksWaitingCount from '@jalwa/hooks/useTasksWaitingCount'
import useWaitingReminders from '@jalwa/hooks/useWaitingReminders'
import { useMemo } from 'react'

import type { TabKey } from './tabs.ts'
import { useSession } from '../auth/SessionContext.tsx'
import useClock from '../components/useClock.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// The number on each tab: rooms with something unread and tasks waiting on the person, in the open workspace, and
// reminders due, in every workspace
const useTabBadges = (): Partial<Record<TabKey, number>> => {
  const { session } = useSession()
  const { workspace, unread } = useWorkspace()
  const tasks = useTasksWaitingCount({ userId: session?.userId ?? '', workspaceId: workspace.id })
  const waiting = useWaitingReminders()
  const times = useMemo(() => waiting.map((row) => row.remind_at), [waiting])
  const now = useClock(times)
  const reminders = times.filter((time) => new Date(time) <= now).length

  return { index: unread.get(workspace.id)?.unreadRooms ?? 0, tasks, reminders }
}

export default useTabBadges
