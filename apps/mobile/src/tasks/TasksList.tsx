import { toEditableText } from '@jalwa/client/mentionText'
import type { TaskRow } from '@jalwa/client/queries/selectTasks'
import { answerActionOf, isAnswered, type TaskState } from '@jalwa/client/taskState'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useTasks from '@jalwa/hooks/useTasks'
import { stripFormatting } from '@jalwa/shared/formatting'
import { memo, useMemo } from 'react'

import taskListItemsOf, { type TaskListItem } from './taskListItemsOf.ts'
import taskStatusOf from './taskStatusOf.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { formatShortWhen } from '../components/dateTime.ts'
import ListItem, { toneOf } from '../components/ListItem.tsx'
import SectionedSwipeList from '../components/SectionedSwipeList.tsx'
import SwipeRow, { type SwipeAction } from '../components/SwipeRow.tsx'
import useClock from '../components/useClock.ts'
import { EmptyTab } from '../shell/TabScreen.tsx'
import { useOpenRoom } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Row = Exclude<TaskListItem, { type: 'header' }>

const textOf = (task: TaskRow, nameOf: (userId: string) => string) =>
  stripFormatting(toEditableText(task.content ?? '', nameOf)).trim() || 'A task'

const statusOf = (task: TaskRow, state: TaskState | null) => {
  const needsHandIn = Boolean(task.needs_hand_in)
  if (!state) {
    return `${task.answered} of ${task.asked} ${needsHandIn ? 'handed in' : 'done'}${task.closed_at ? ' · Closed' : ''}`
  }
  if (task.closed_at) return `Closed · ${taskStatusOf(needsHandIn, state)}`
  // A task still waiting says only what's unusual about it
  if (state === 'not_done') return needsHandIn ? 'Send your work in your thread, then hand it in' : null
  return taskStatusOf(needsHandIn, state)
}

// Memoised, so locking the scroll during a swipe, which re-renders the list, leaves the rows alone
const TaskListRow = memo(
  ({ row, userId, nameOf, now }: { row: Row; userId: string; nameOf: (userId: string) => string; now: Date }) => {
    const theme = useTheme()
    const db = useClientDatabase()
    const openRoom = useOpenRoom()
    const { task } = row
    const state = row.type === 'asked' ? row.state : null
    const forUserId = row.type === 'asked' ? row.task.for_user_id : userId
    const text = textOf(task, nameOf)
    const isWaiting = state !== null && !task.closed_at && !isAnswered(state)
    const dueAt = task.due_at ? new Date(task.due_at) : null
    const when = dueAt && `Due ${formatShortWhen(dueAt, now)}`
    const forWhom = forUserId === userId ? '' : ` · For ${nameOf(forUserId).split(' ')[0]}`
    const meta = `${task.room_name ?? 'A room'}${row.type === 'asked' ? ` · ${nameOf(task.sender_user_id)}` : ''}${forWhom}`
    const status = statusOf(task, state)
    const tone = toneOf(isWaiting, dueAt, now)

    // A plain task is ticked from here; a hand-in waits on work sent in its thread
    const action = state && !task.closed_at ? answerActionOf(Boolean(task.needs_hand_in), state) : null
    const leftActions: SwipeAction[] =
      action === 'mark_done' || action === 'mark_not_done'
        ? [
            {
              key: action,
              label: action === 'mark_done' ? 'Done' : 'Not done',
              icon: action === 'mark_done' ? 'checkmark-circle' : 'arrow-undo',
              color: action === 'mark_done' ? theme.accent : '#868e96',
              onPress: () => {
                setTaskDone(db, { todo: task, personId: forUserId, userId, isDone: action === 'mark_done' }).catch(
                  (error: unknown) => {
                    console.error('[TASK] Could not answer it', error)
                  },
                )
              },
            },
          ]
        : []

    return (
      <SwipeRow
        testID={`task-row-${text}`}
        accessibilityLabel={[text, meta, when, tone === 'late' && 'Overdue', status].filter(Boolean).join('. ')}
        background={theme.background}
        leftActions={leftActions}
        onPress={() => {
          // A hand-in asked of someone opens their private thread, where the work and Hand in are
          const isHandIn = row.type === 'asked' && Boolean(task.needs_hand_in)
          openRoom(task.room_id, {
            place: {
              messageId: task.message_id,
              ...(isHandIn && { threadRootId: task.message_id, threadUserId: forUserId }),
            },
          })
        }}
      >
        <ListItem meta={meta} when={when} tone={tone} text={text} status={status} />
      </SwipeRow>
    )
  },
)
TaskListRow.displayName = 'TaskListRow'

/**
 * The Tasks tab: what is asked of the person and the accounts they look after, under To do, To hand in and Done, then
 * what they sent, with how many have answered. Swipe a plain task to tick it; tap one to go to it in its room, or a
 * hand-in to its private thread.
 */
const TasksList = ({ search }: { search: string }) => {
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const { nameOf } = usePeopleNames(workspace.id)
  const { asked, sent, isLoading } = useTasks({ userId, workspaceId: workspace.id })
  const items = useMemo(
    () => taskListItemsOf(asked, sent, { search, textOf: (task) => textOf(task, nameOf) }),
    [asked, sent, search, nameOf],
  )
  // A due time turns red as it passes, without waiting for the rows to change
  const now = useClock(useMemo(() => [...asked, ...sent].map((task) => task.due_at), [asked, sent]))
  const extraData = useMemo(() => ({ nameOf, now }), [nameOf, now])

  if (!isLoading && items.length === 0) {
    return (
      <EmptyTab
        icon='checkbox-outline'
        text={search.trim() ? 'No tasks match.' : 'Tasks asked of you, and those you sent, will show here.'}
      />
    )
  }
  return (
    <SectionedSwipeList
      items={items}
      extraData={extraData}
      renderRow={(row) => <TaskListRow row={row} userId={userId} nameOf={nameOf} now={now} />}
    />
  )
}

export default TasksList
