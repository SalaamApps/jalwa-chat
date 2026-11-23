import { useQuery } from '@powersync/react'

import Button from '../../components/Button.tsx'
import ScreenHeader from '../../components/ScreenHeader.tsx'
import Section from '../../components/Section.tsx'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '../../data/usePeopleNames.ts'
import { useNavigation } from '../NavigationContext.tsx'

type TaskRow = {
  id: string
  room_id: string
  sender_user_id: string
  due_at: string | null
  closed_at: string | null
  content: string | null
  room_name: string | null
  needs_hand_in: number | null
  done: number
  asked: number
  // Who it asks: the person signed in, or a linked account they look after
  for_user_id?: string
}

// done follows isAnswered in ../room/taskState.ts, as the room's task card counts it, so change them together
const TASK_COLUMNS = `todo.id, todo.room_id, todo.sender_user_id, todo.due_at, todo.closed_at, todo.needs_hand_in, message.content, user_room.name AS room_name,
  (SELECT count(*) FROM todo_response WHERE todo_response.todo_id = todo.id
    AND todo_response.thread_user_id IN (SELECT user_id FROM todo_recipient WHERE todo_recipient.todo_id = todo.id)
    AND NOT EXISTS
    (SELECT 1 FROM todo_review WHERE todo_review.todo_id = todo.id AND todo_review.thread_user_id = todo_response.thread_user_id
     AND todo_review.verdict = 'returned' AND todo_review.reviewed_at >= todo_response.submitted_at)) AS done,
  (SELECT count(*) FROM todo_recipient WHERE todo_recipient.todo_id = todo.id) AS asked`
const TASK_JOINS = `LEFT JOIN message ON message.id = todo.message_id LEFT JOIN user_room ON user_room.room_id = todo.room_id`

const TaskList = ({ tasks, empty }: { tasks: TaskRow[]; empty: string }) => {
  const { me, workspace, go } = useNavigation()
  const { nameOf } = usePeopleNames(workspace.id)

  if (tasks.length === 0) return <p className='text-zinc-600'>{empty}</p>

  return tasks.map((task) => (
    <article key={`${task.id}:${task.for_user_id ?? ''}`} className='flex items-start gap-4'>
      <div className='min-w-0 flex-1'>
        <p className='truncate'>{task.content}</p>
        <p className='text-xs text-zinc-600'>
          {task.for_user_id && task.for_user_id !== me.user.id && `For ${nameOf(task.for_user_id)}. `}
          {task.room_name}, from {nameOf(task.sender_user_id)}. {task.done} of {task.asked}{' '}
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
  const { data: asked } = useQuery<TaskRow>(
    `SELECT ${TASK_COLUMNS}, todo_recipient.user_id AS for_user_id
     FROM todo_recipient JOIN todo ON todo.id = todo_recipient.todo_id ${TASK_JOINS}
     WHERE todo.workspace_id = ?2 AND (todo_recipient.user_id = ?1 OR todo_recipient.user_id IN
       (SELECT user_id FROM workspace_member WHERE linked_to_user_id = ?1 AND workspace_id = ?2))
     ORDER BY todo.closed_at IS NOT NULL, todo.due_at IS NULL, todo.due_at`,
    [me.user.id, workspace.id],
  )
  const { data: sent } = useQuery<TaskRow>(
    `SELECT ${TASK_COLUMNS} FROM todo ${TASK_JOINS} WHERE todo.sender_user_id = ?1 AND todo.workspace_id = ?2
     ORDER BY todo.closed_at IS NOT NULL, todo.due_at IS NULL, todo.due_at`,
    [me.user.id, workspace.id],
  )

  return (
    <>
      <ScreenHeader
        title='Tasks'
        description='Tasks people asked of you and the accounts you look after, and tasks you sent.'
      />
      <div className='flex-1 overflow-y-auto px-6'>
        <Section title='Asked of you'>
          <TaskList tasks={asked} empty='Nobody has asked you to do anything.' />
        </Section>
        <Section title='You sent'>
          <TaskList tasks={sent} empty='You have not sent a task. Make one from a room’s composer.' />
        </Section>
      </div>
    </>
  )
}

export default TasksScreen
