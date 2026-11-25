import makeKeyedId from './makeKeyedId.ts'

/**
 * The id of a person's read cursor: in a room, in one thread of it, or in one person's private thread on a task, which
 * the task's sender reads apart from everyone else's. The backend makes it again and refuses a row that doesn't match.
 */
const makeReadCursorId = (
  userId: string,
  roomId: string,
  threadId: string | null = null,
  threadUserId: string | null = null,
): string => makeKeyedId('read_cursor', userId, roomId, threadId ?? 'room', ...(threadUserId ? [threadUserId] : []))

export default makeReadCursorId
