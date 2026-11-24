import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import selectLabels from '@jalwa/client/queries/selectLabels'
import selectRoomGrouping from '@jalwa/client/queries/selectRoomGrouping'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseRoomGrouping = { userId: string; organisationId: string; workspaceId: string }

/**
 * The labels the person's room list is grouped by, in order, kept live: those of the group they chose, or else the
 * workspace's default. Empty when the list is not grouped. Sort rooms into them with groupRoomsByLabel.
 */
const useRoomGrouping = ({ userId, organisationId, workspaceId }: UseRoomGrouping) => {
  const db = useClientDatabase()
  const { data: grouping } = useQuery(selectRoomGrouping(db, { userId, workspaceId }))
  const { data: labels } = useQuery(selectLabels(db, { organisationId, workspaceId }))
  const groupId = parseJsonColumn<string[]>(grouping[0]?.grouping_group_ids ?? null, [])[0]
  return useMemo(
    () => (groupId ? labels.filter((label) => label.group_id === groupId && !label.archived_at) : []),
    [groupId, labels],
  )
}

export default useRoomGrouping
