import selectSupportInbox from '@jalwa/client/queries/selectSupportInbox'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// A workspace's support conversations for its admins, waiting first, with each one's unread count
const useSupportInbox = ({ userId, workspaceId }: { userId: string; workspaceId: string }) => {
  const db = useClientDatabase()
  return useQuery(selectSupportInbox(db, { userId, workspaceId }))
}

export default useSupportInbox
