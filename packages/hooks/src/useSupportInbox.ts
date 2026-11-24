import selectSupportInbox from '@jalwa/client/queries/selectSupportInbox'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// A workspace's support conversations for its admins, waiting first, with each one's unread count
const useSupportInbox = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  const query = useQuery(selectSupportInbox(db, { userId, workspaceId }))
  // useQuery keeps the last workspace's rows while the new query runs
  const data = useMemo(
    () => query.data.filter((conversation) => conversation.workspace_id === workspaceId),
    [query.data, workspaceId],
  )
  return { ...query, data }
}

export default useSupportInbox
