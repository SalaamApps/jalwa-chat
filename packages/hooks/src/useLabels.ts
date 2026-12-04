import compareLabels from '@jalwa/client/compareLabels'
import selectLabelGroups from '@jalwa/client/queries/selectLabelGroups'
import selectLabels from '@jalwa/client/queries/selectLabels'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseLabels = { organisationId: string; workspaceId: string }

/**
 * The labels and label groups used in a workspace, kept live, in the order they show in. Archived ones are in
 * labels and groups, for admins; the active ones are split by what they apply to, for pickers.
 */
const useLabels = ({ organisationId, workspaceId }: UseLabels) => {
  const db = useClientDatabase()
  const labelQuery = useQuery(selectLabels(db, { organisationId, workspaceId }))
  const groupQuery = useQuery(selectLabelGroups(db, { organisationId, workspaceId }))
  return useMemo(() => {
    // useQuery keeps the last workspace's rows while the new queries run
    const isHere = (row: { organisation_id: string | null; workspace_id: string | null }) =>
      row.organisation_id === organisationId && (row.workspace_id === null || row.workspace_id === workspaceId)
    const labels = labelQuery.data.filter(isHere).sort(compareLabels)
    const active = labels.filter((label) => !label.archived_at)
    return {
      labels,
      groups: groupQuery.data.filter(isHere).sort(compareLabels),
      peopleLabels: active.filter((label) => label.applies_to === LabelAppliesTo.people),
      roomLabels: active.filter((label) => label.applies_to === LabelAppliesTo.rooms),
      isLoading: labelQuery.isLoading || groupQuery.isLoading,
      error: labelQuery.error ?? groupQuery.error,
    }
  }, [
    organisationId,
    workspaceId,
    labelQuery.data,
    labelQuery.isLoading,
    labelQuery.error,
    groupQuery.data,
    groupQuery.isLoading,
    groupQuery.error,
  ])
}

export default useLabels
