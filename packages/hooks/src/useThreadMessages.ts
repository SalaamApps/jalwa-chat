import selectThreadReplies from '@jalwa/client/queries/selectThreadReplies'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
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
  const { data: roots } = useQuery(
    db.selectFrom('message').selectAll().where('id', '=', threadId).$castTo<MessageRow>(),
  )
  const { data: replies, isLoading } = useQuery(selectThreadReplies(db, { threadId, threadUserId }))
  return { root: roots[0] ?? null, replies, isLoading }
}

export default useThreadMessages
