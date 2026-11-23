import type { TaskRow } from '@jalwa/client/queries/selectTasks'
import useTasks from '@jalwa/hooks/useTasks'

import Button from '../../components/Button.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import Section from '../../components/Section.tsx'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'

// Who it asks: the person signed in, or a linked account they look after. Only on tasks asked of them.
type TaskListRow = TaskRow & { for_user_id?: string | null }

const TaskList = ({ tasks, empty, isReady }: { tasks: TaskListRow[]; empty: string; isReady: boolean }) => {
  const { me, workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)

  if (tasks.length === 0) return isReady && <p className='text-zinc-600'>{empty}</p>

  return tasks.map((task) => (
    <article key={`${task.id}:${task.for_user_id ?? ''}`} className='flex items-start gap-4'>
      <div className='min-w-0 flex-1'>
        <p className='truncate'>{task.content}</p>
        <p className='text-xs text-zinc-600'>
          {task.for_user_id && task.for_user_id !== me.user.id && `For ${nameOf(task.for_user_id)}. `}
          {task.room_name}, from {nameOf(task.sender_user_id)}. {task.answered} of {task.asked}{' '}
          {task.needs_hand_in ? 'handed in' : 'done'}
          {task.due_at && `, due ${formatTime(task.due_at)}`}
          {task.closed_at && ', closed'}
        </p>
      </div>
      <Button
        variant='ghost'
        onClick={() => {
          go({ kind: 'room', roomId: task.room_id })
        }}
      >
        Open room
      </Button>
    </article>
  ))
}

const TasksScreen = () => {
  const { me, workspace } = useNavigation()
  const { asked, sent, isLoading, error } = useTasks({ userId: me.user.id, workspaceId: workspace.id })

  return (
    <>
      <ScreenHeader
        title='Tasks'
        description='Tasks people asked of you and the accounts you look after, and tasks you sent.'
      />
      <div className='flex-1 overflow-y-auto px-6'>
        {error && <p className='pt-4 text-red-700'>The tasks could not be read: {error.message}</p>}
        {isLoading && <p className='pt-4 text-zinc-600'>Loading tasks…</p>}
        <Section title='Asked of you'>
          <TaskList tasks={asked} empty='Nobody has asked you to do anything.' isReady={!isLoading && !error} />
        </Section>
        <Section title='You sent'>
          <TaskList
            tasks={sent}
            empty='You have not sent a task. Make one from a room’s composer.'
            isReady={!isLoading && !error}
          />
        </Section>
      </div>
    </>
  )
}

export default TasksScreen
