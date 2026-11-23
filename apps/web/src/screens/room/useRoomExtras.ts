import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import parseJsonColumn from '../../data/parseJsonColumn.ts'

export type MessageRow = {
  id: string
  room_id: string
  seq: number | null
  author_user_id: string
  content: string
  reply_to_message_id: string | null
  thread_id: string | null
  thread_user_id: string | null
  client_created_at: string
  edited_at: string | null
  deleted_at: string | null
  expires_at: string | null
}

export type AttachmentRow = {
  id: string
  message_id: string
  stored_file_id: string
  kind: string
  name: string
  size_bytes: number | null
}
export type PollRow = {
  id: string
  message_id: string
  question: string
  options: string
  allows_multiple: number
  closes_at: string | null
  closed_at: string | null
}
export type VoteRow = { poll_id: string; user_id: string; option_ids: string }
export type TodoRow = {
  id: string
  message_id: string
  sender_user_id: string
  due_at: string | null
  needs_hand_in: number | null
  closed_at: string | null
}
export type TodoPersonRow = { todo_id: string; user_id: string }
export type ResponseRow = { todo_id: string; thread_user_id: string; submitted_at: string }
export type ReviewRow = { todo_id: string; thread_user_id: string; verdict: TodoReviewVerdict; reviewed_at: string }

const DEFAULT_QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀']

const groupBy = <Row, Key>(rows: Row[], keyOf: (row: Row) => Key) => {
  const grouped = new Map<Key, Row[]>()
  for (const row of rows) {
    const key = keyOf(row)
    grouped.set(key, [...(grouped.get(key) ?? []), row])
  }
  return grouped
}

/**
 * Everything hung off a room's messages, read once for the room and grouped by message, so each message renders
 * without its own queries.
 */
const useRoomExtras = (roomId: string, userId: string) => {
  const { data: reactions } = useQuery<{ message_id: string; user_id: string; emoji: string }>(
    'SELECT message_id, user_id, emoji FROM message_reaction WHERE room_id = ? ORDER BY reacted_at',
    [roomId],
  )
  const { data: attachments } = useQuery<AttachmentRow>(
    'SELECT * FROM attachment WHERE room_id = ? ORDER BY position',
    [roomId],
  )
  const { data: polls } = useQuery<PollRow>('SELECT * FROM poll WHERE room_id = ?', [roomId])
  const { data: votes } = useQuery<VoteRow>('SELECT poll_id, user_id, option_ids FROM poll_vote WHERE room_id = ?', [
    roomId,
  ])
  const { data: pins } = useQuery<{ message_id: string }>('SELECT message_id FROM message_pin WHERE room_id = ?', [
    roomId,
  ])
  const { data: saved } = useQuery<{ message_id: string; remind_at: string | null }>(
    'SELECT message_id, remind_at FROM saved_message WHERE room_id = ?',
    [roomId],
  )
  const { data: forwards } = useQuery<{ message_id: string; original_author_name: string | null }>(
    'SELECT message_id, original_author_name FROM message_forward WHERE room_id = ?',
    [roomId],
  )
  const { data: todos } = useQuery<TodoRow>('SELECT * FROM todo WHERE room_id = ?', [roomId])
  const { data: recipients } = useQuery<TodoPersonRow>(
    'SELECT todo_id, user_id FROM todo_recipient WHERE room_id = ?',
    [roomId],
  )
  const { data: responses } = useQuery<ResponseRow>(
    'SELECT todo_id, thread_user_id, submitted_at FROM todo_response WHERE room_id = ?',
    [roomId],
  )
  const { data: reviews } = useQuery<ReviewRow>(
    'SELECT todo_id, thread_user_id, verdict, reviewed_at FROM todo_review WHERE room_id = ?',
    [roomId],
  )
  const { data: threadCounts } = useQuery<{ thread_id: string; thread_user_id: string | null; replies: number }>(
    `SELECT thread_id, thread_user_id, count(*) AS replies FROM message
     WHERE room_id = ? AND thread_id IS NOT NULL AND deleted_at IS NULL GROUP BY thread_id, thread_user_id`,
    [roomId],
  )
  const { data: hidden } = useQuery<{ hidden_user_id: string }>('SELECT hidden_user_id FROM hidden_person')
  // The linked accounts this person looks after, who they act for on tasks
  const { data: linked } = useQuery<{ user_id: string }>(
    `SELECT user_id FROM workspace_member WHERE linked_to_user_id = ?
     AND workspace_id = (SELECT workspace_id FROM user_room WHERE room_id = ?)`,
    [userId, roomId],
  )
  const { data: preference } = useQuery<{ quick_reactions: string | null }>(
    'SELECT quick_reactions FROM user_preference',
  )

  return useMemo(
    () => ({
      reactionsByMessage: groupBy(reactions, (row) => row.message_id),
      attachmentsByMessage: groupBy(attachments, (row) => row.message_id),
      pollsByMessage: new Map(polls.map((poll) => [poll.message_id, poll])),
      votesByPoll: groupBy(votes, (row) => row.poll_id),
      pinnedIds: new Set(pins.map((pin) => pin.message_id)),
      savedByMessage: new Map(saved.map((row) => [row.message_id, row])),
      forwardsByMessage: new Map(forwards.map((row) => [row.message_id, row])),
      todosByMessage: new Map(todos.map((todo) => [todo.message_id, todo])),
      recipientsByTodo: groupBy(recipients, (row) => row.todo_id),
      responsesByTodo: groupBy(responses, (row) => row.todo_id),
      reviewsByTodo: groupBy(reviews, (row) => row.todo_id),
      threadCountsByRoot: groupBy(threadCounts, (row) => row.thread_id),
      hiddenUserIds: new Set(hidden.map((row) => row.hidden_user_id)),
      linkedUserIds: linked.map((row) => row.user_id),
      quickReactions:
        parseJsonColumn<string[] | null>(preference[0]?.quick_reactions ?? null, null) ?? DEFAULT_QUICK_REACTIONS,
      parseOptions: (poll: PollRow) => parseJsonColumn<{ id: string; text: string }[]>(poll.options, []),
    }),
    [
      preference,
      reactions,
      attachments,
      polls,
      votes,
      pins,
      saved,
      forwards,
      todos,
      recipients,
      responses,
      reviews,
      threadCounts,
      hidden,
      linked,
    ],
  )
}

export type RoomExtras = ReturnType<typeof useRoomExtras>

export default useRoomExtras
