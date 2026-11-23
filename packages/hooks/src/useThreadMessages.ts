import selectMessage from '@jalwa/client/queries/selectMessage'
import selectThreadReplies from '@jalwa/client/queries/selectThreadReplies'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

type UseThreadMessages = {
  threadId: string
  // In a task's thread, whose private thread it is. Null for a thread everyone reads.
  threadUserId: string | null
}

// A thread's first message and its replies, oldest first, kept live
const useThreadMessages = ({ threadId, threadUserId }: UseThreadMessages) => {
  const db = useClientDatabase()
  const rootQuery = useQuery(selectMessage(db, { messageId: threadId }))
  const replyQuery = useQuery(selectThreadReplies(db, { threadId, threadUserId }))
  // useQuery keeps the last rows while a changed query runs, so rows of another thread are left out
  return {
    root: rootQuery.data.find((message) => message.id === threadId) ?? null,
    replies: replyQuery.data.filter((reply) => reply.thread_id === threadId && reply.thread_user_id === threadUserId),
    isLoading: rootQuery.isLoading || replyQuery.isLoading,
    error: rootQuery.error ?? replyQuery.error,
  }
}

export default useThreadMessages
