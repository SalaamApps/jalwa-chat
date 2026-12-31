import { answerActionOf, isAnswered } from '@jalwa/client/taskState'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useTasks from '@jalwa/hooks/useTasks'
import { memo, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import taskListItemsOf, {
  type TaskKind,
  type TaskListItem,
  type TaskSide,
  waitingCountsOf,
} from '@jalwa/client/taskListItemsOf'
import taskListStatusOf, { taskTextOf } from '@jalwa/client/taskListStatusOf'
import { useSession } from '../auth/SessionContext.tsx'
import { formatShortWhen } from '@jalwa/client/dateTime'
import ListItem, { toneOf } from '../components/ListItem.tsx'
import SectionedSwipeList from '../components/SectionedSwipeList.tsx'
import SwipeRow, { type SwipeAction } from '../components/SwipeRow.tsx'
import useClock from '../components/useClock.ts'
import { Chip } from '../rooms/RoomFilters.tsx'
import { EmptyTab } from '../shell/TabScreen.tsx'
import { useOpenRoom } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Row = Exclude<TaskListItem, { type: 'header' }>

const EMPTY_TEXTS: Record<TaskKind, Record<TaskSide, string>> = {
  tasks: {
    for_you: 'Tasks set for you, or the accounts you look after, will show here.',
    by_you: 'Tasks you send from a room will show here.',
  },
  assignments: {
    for_you: 'Work to hand in, set for you or the accounts you look after, will show here.',
    by_you: 'Tasks you send asking people to hand something in will show here.',
  },
}

const KIND_CHIPS: { value: TaskKind; label: string }[] = [
  { value: 'tasks', label: 'Tasks' },
  { value: 'assignments', label: 'Assignments' },
]
const SIDE_CHIPS: { value: TaskSide; label: string }[] = [
  { value: 'for_you', label: 'Set for you' },
  { value: 'by_you', label: 'Set by you' },
]

// Memoised, so locking the scroll during a swipe, which re-renders the list, leaves the rows alone
const TaskListRow = memo(
  ({ row, userId, nameOf, now }: { row: Row; userId: string; nameOf: (userId: string) => string; now: Date }) => {
    const theme = useTheme()
    const db = useClientDatabase()
    const openRoom = useOpenRoom()
    const { task } = row
    const state = row.type === 'asked' ? row.state : null
    const forUserId = row.type === 'asked' ? row.task.for_user_id : userId
    const text = taskTextOf(task, nameOf)
    const isWaiting = state !== null && !task.closed_at && !isAnswered(state)
    const dueAt = task.due_at ? new Date(task.due_at) : null
    const when = dueAt && `Due ${formatShortWhen(dueAt, now)}`
    const forWhom = forUserId === userId ? '' : ` · For ${nameOf(forUserId).split(' ')[0]}`
    const meta = `${task.room_name ?? 'A room'}${row.type === 'asked' ? ` · ${task.sender_user_id === userId ? 'You' : nameOf(task.sender_user_id)}` : ''}${forWhom}`
    const status = taskListStatusOf(task, state)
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
          // An assignment set for someone opens their private thread, where the work is sent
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
 * The Tasks tab: tasks and assignments apart, each set for the person and the accounts they look after, or set by them
 * with how many have answered. Set by you shows only to those who have set some. Swipe a plain task to tick it; tap
 * one to go to it in its room, or an assignment to its private thread.
 */
const TasksList = () => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const { nameOf } = usePeopleNames(workspace.id)
  const { taskSort } = usePreferences()
  const { asked, sent, isLoading } = useTasks({ userId, workspaceId: workspace.id, sort: taskSort })
  const [kind, setKind] = useState<TaskKind>('tasks')
  const [chosenSide, setChosenSide] = useState<TaskSide>('for_you')
  const hasSet = sent.length > 0
  const side = hasSet ? chosenSide : 'for_you'
  const items = useMemo(() => taskListItemsOf(asked, sent, { kind, side }), [asked, sent, kind, side])
  // Each chip says how many wait on the person, so work waiting on the other one isn't missed
  const waiting = useMemo(() => waitingCountsOf(asked), [asked])
  // A due time turns red as it passes, without waiting for the rows to change
  const now = useClock(useMemo(() => [...asked, ...sent].map((task) => task.due_at), [asked, sent]))
  const extraData = useMemo(() => ({ nameOf, now }), [nameOf, now])

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { borderBottomColor: theme.line }]}>
        <View style={styles.chips}>
          {KIND_CHIPS.map((chip) => (
            <Chip
              key={chip.value}
              testID={`tasks-kind-${chip.value}`}
              label={waiting[chip.value] > 0 ? `${chip.label} ${waiting[chip.value]}` : chip.label}
              isSelected={kind === chip.value}
              onPress={() => {
                setKind(chip.value)
              }}
            />
          ))}
        </View>
        {hasSet && (
          <View style={styles.chips}>
            {SIDE_CHIPS.map((chip) => (
              <Chip
                key={chip.value}
                testID={`tasks-side-${chip.value}`}
                label={chip.label}
                isSelected={side === chip.value}
                onPress={() => {
                  setChosenSide(chip.value)
                }}
              />
            ))}
          </View>
        )}
      </View>
      {!isLoading && items.length === 0 ? (
        <EmptyTab icon='checkbox-outline' text={EMPTY_TEXTS[kind][side]} />
      ) : (
        <SectionedSwipeList
          items={items}
          extraData={extraData}
          renderRow={(row) => <TaskListRow row={row} userId={userId} nameOf={nameOf} now={now} />}
        />
      )}
    </View>
  )
}

export default TasksList

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
