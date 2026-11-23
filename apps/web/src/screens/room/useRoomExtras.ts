import groupBy from '@jalwa/client/groupBy'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import usePinnedMessages from '@jalwa/hooks/usePinnedMessages'
import useRoomPolls from '@jalwa/hooks/useRoomPolls'
import useRoomReactions from '@jalwa/hooks/useRoomReactions'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

export type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'

export type AttachmentRow = {
  id: string
  message_id: string
  stored_file_id: string
  kind: string
  name: string
  size_bytes: number | null
}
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

/**
 * Everything hung off a room's messages, read once for the room and grouped by message, so each message renders
 * without its own queries.
 */
const useRoomExtras = (roomId: string, userId: string) => {
  const { reactionsByMessage } = useRoomReactions(roomId)
  const { data: attachments } = useQuery<AttachmentRow>(
    'SELECT * FROM attachment WHERE room_id = ? ORDER BY position',
    [roomId],
  )
  const { pollsByMessage } = useRoomPolls(roomId, userId)
  const { pinned, pinnedIds, isLoading: isLoadingPins } = usePinnedMessages(roomId)
  const { savedByMessage } = useSavedMessages()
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
      reactionsByMessage,
      attachmentsByMessage: groupBy(attachments, (row) => row.message_id),
      pollsByMessage,
      pinned,
      pinnedIds,
      isLoadingPins,
      savedByMessage,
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
    }),
    [
      preference,
      reactionsByMessage,
      attachments,
      pollsByMessage,
      pinned,
      pinnedIds,
      isLoadingPins,
      savedByMessage,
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
