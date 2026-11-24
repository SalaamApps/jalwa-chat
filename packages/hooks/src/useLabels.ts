import selectLabelGroups from '@jalwa/client/queries/selectLabelGroups'
import selectLabels from '@jalwa/client/queries/selectLabels'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseLabels = { organisationId: string; workspaceId: string }

/**
 * The labels and label groups used in a workspace, kept live, in the order admins set. Archived ones are in labels
 * and groups, for admins; the active ones are split by what they apply to, for pickers.
 */
const useLabels = ({ organisationId, workspaceId }: UseLabels) => {
  const db = useClientDatabase()
  const labelQuery = useQuery(selectLabels(db, { organisationId, workspaceId }))
  const groupQuery = useQuery(selectLabelGroups(db, { organisationId, workspaceId }))
  return useMemo(() => {
    const active = labelQuery.data.filter((label) => !label.archived_at)
    return {
      labels: labelQuery.data,
      groups: groupQuery.data,
      peopleLabels: active.filter((label) => label.applies_to === LabelAppliesTo.people),
      roomLabels: active.filter((label) => label.applies_to === LabelAppliesTo.rooms),
      isLoading: labelQuery.isLoading || groupQuery.isLoading,
      error: labelQuery.error ?? groupQuery.error,
    }
  }, [labelQuery.data, labelQuery.isLoading, labelQuery.error, groupQuery.data, groupQuery.isLoading, groupQuery.error])
}

export default useLabels
