import { formatShortWhen } from '@jalwa/client/dateTime'
import taskListItemsOf, {
  type TaskKind,
  type TaskListItem,
  type TaskSide,
  waitingCountsOf,
} from '@jalwa/client/taskListItemsOf'
import taskListStatusOf, { taskTextOf } from '@jalwa/client/taskListStatusOf'
import { answerActionOf, isAnswered } from '@jalwa/client/taskState'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useTasks from '@jalwa/hooks/useTasks'
import { useNavigate } from '@tanstack/react-router'
import { cn } from 'cn'
import { Check, ListTodo } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.tsx'
import useClock from '../components/useClock.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import ListRow, { toneOf } from './ListRow.tsx'
import PersonalPage from './PersonalPage.tsx'

type Row = Exclude<TaskListItem, { type: 'header' }>

const EMPTY_TEXTS: Record<TaskKind, Record<TaskSide, { title: string; description: string }>> = {
  tasks: {
    for_you: { title: 'No tasks', description: 'Tasks set for you, or the accounts you look after, show here.' },
    by_you: { title: 'No tasks set', description: 'Tasks you send from a room’s + menu show here.' },
  },
  assignments: {
    for_you: {
      title: 'No assignments',
      description: 'Work to hand in, set for you or the accounts you look after, shows here.',
    },
    by_you: {
      title: 'No assignments set',
      description: 'Tasks you send asking people to hand something in show here.',
    },
  },
}

/**
 * Tasks, as the phone's tab has them: tasks and assignments on their own tabs, each set for the person and the
 * accounts they look after, or set by them with how many have answered. Set by you shows only to those who have set
 * some. A plain task is ticked from here; a click opens one in its room, or an assignment in its private thread, where
 * the work is sent.
 */
const TasksPage = () => {
  const db = useClientDatabase()
  const navigate = useNavigate()
  const { me, workspace } = useWorkspace()
  const userId = me.user.id
  const { nameOf } = usePeopleNames(workspace.id)
  const { taskSort } = usePreferences()
  const { asked, sent, isLoading, error } = useTasks({ userId, workspaceId: workspace.id, sort: taskSort })
  const [kind, setKind] = useState<TaskKind>('tasks')
  const [chosenSide, setChosenSide] = useState<TaskSide>('for_you')
  const hasSet = sent.length > 0
  const side = hasSet ? chosenSide : 'for_you'
  const items = useMemo(() => taskListItemsOf(asked, sent, { kind, side }), [asked, sent, kind, side])
  // Each tab says how many wait on the person, so work waiting on the other one isn't missed
  const waiting = useMemo(() => waitingCountsOf(asked), [asked])
  // A due time turns red as it passes, without waiting for the rows to change
  const now = useClock(useMemo(() => [...asked, ...sent].map((task) => task.due_at), [asked, sent]))

  const renderRow = (row: Row) => {
    const { task } = row
    const state = row.type === 'asked' ? row.state : null
    const forUserId = row.type === 'asked' ? row.task.for_user_id : userId
    const text = taskTextOf(task, nameOf)
    const isWaiting = state !== null && !task.closed_at && !isAnswered(state)
    const dueAt = task.due_at ? new Date(task.due_at) : null
    const forWhom = forUserId === userId ? '' : ` · For ${nameOf(forUserId).split(' ')[0]}`
    const from =
      row.type === 'asked' ? ` · ${task.sender_user_id === userId ? 'You' : nameOf(task.sender_user_id)}` : ''
    // A plain task is ticked from here; a hand-in waits on work sent in its thread
    const action = state && !task.closed_at ? answerActionOf(Boolean(task.needs_hand_in), state) : null
    const canTick = action === 'mark_done' || action === 'mark_not_done'
    const isDone = action === 'mark_not_done'
    // A hand-in asked of someone opens their private thread
    const threadUser = row.type === 'asked' && task.needs_hand_in ? forUserId : undefined

    return (
      <ListRow
        key={row.key}
        meta={`${task.room_name ?? 'A room'}${from}${forWhom}`}
        when={dueAt && `Due ${formatShortWhen(dueAt, now)}`}
        tone={toneOf(isWaiting, dueAt, now)}
        text={text}
        status={taskListStatusOf(task, state)}
        isDone={isDone}
        leading={
          canTick && (
            <button
              type='button'
              role='checkbox'
              aria-checked={isDone}
              aria-label={`Done: ${text}`}
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2',
                isDone ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50',
              )}
              onClick={() => {
                setTaskDone(db, { todo: task, personId: forUserId, userId, isDone: !isDone }).catch(
                  (caught: unknown) => {
                    console.error('[TASK] Could not answer it', caught)
                  },
                )
              }}
            >
              {isDone && <Check className='size-3' strokeWidth={3} />}
            </button>
          )
        }
        onOpen={() => {
          void navigate({
            to: '/w/$workspaceId/rooms/$roomId',
            params: { workspaceId: workspace.id, roomId: task.room_id },
            search: { message: task.message_id, threadUser },
          })
        }}
      />
    )
  }

  const empty = EMPTY_TEXTS[kind][side]
  const list =
    !isLoading && !error && items.length === 0 ? (
      <Empty className='border'>
        <EmptyHeader>
          <EmptyMedia variant='icon'>
            <ListTodo />
          </EmptyMedia>
          <EmptyTitle>{empty.title}</EmptyTitle>
          <EmptyDescription>{empty.description}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    ) : (
      <ul className='overflow-hidden rounded-lg border'>
        {items.map((item) =>
          item.type === 'header' ? (
            <li key={item.key} className='border-b bg-muted/50 px-3 py-1.5 text-xs font-semibold'>
              {item.title}
            </li>
          ) : (
            renderRow(item)
          ),
        )}
      </ul>
    )
  // Radix shows only the chosen tab's content, so each tab holds the one list
  const sideTabs = hasSet ? (
    <Tabs
      value={side}
      className='gap-3'
      onValueChange={(value) => {
        setChosenSide(value as TaskSide)
      }}
    >
      <TabsList>
        <TabsTrigger value='for_you'>Set for you</TabsTrigger>
        <TabsTrigger value='by_you'>Set by you</TabsTrigger>
      </TabsList>
      <TabsContent value='for_you'>{list}</TabsContent>
      <TabsContent value='by_you'>{list}</TabsContent>
    </Tabs>
  ) : (
    list
  )

  return (
    <PersonalPage
      title='Tasks'
      description='Tasks and assignments set for you and the accounts you look after, and those you set.'
    >
      {error && <p className='text-sm text-destructive'>The tasks couldn’t be read.</p>}
      <Tabs
        value={kind}
        className='gap-4'
        onValueChange={(value) => {
          setKind(value as TaskKind)
        }}
      >
        <TabsList>
          <TabsTrigger value='tasks'>Tasks{waiting.tasks > 0 && ` ${waiting.tasks}`}</TabsTrigger>
          <TabsTrigger value='assignments'>
            Assignments{waiting.assignments > 0 && ` ${waiting.assignments}`}
          </TabsTrigger>
        </TabsList>
        <TabsContent value='tasks'>{sideTabs}</TabsContent>
        <TabsContent value='assignments'>{sideTabs}</TabsContent>
      </Tabs>
    </PersonalPage>
  )
}

export default TasksPage
