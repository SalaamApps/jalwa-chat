import { LabelAppliesTo, type LabelAudience } from '@jalwa/shared/labels'
import { RoomKind } from '@jalwa/shared/rooms'
import { useQuery } from '@powersync/react'

import type { Workspace } from '../screens/NavigationContext.tsx'

export type LabelOption = {
  id: string
  name: string
  applies_to: LabelAppliesTo
  group_id: string | null
  workspace_id: string | null
  audience: LabelAudience
  color: string | null
  archived_at: string | null
}

// The rooms and labels an admin picks from in forms, from the rows their device holds
const useWorkspaceOptions = (workspace: Workspace) => {
  const { data: rooms } = useQuery<{ room_id: string; name: string }>(
    'SELECT room_id, name FROM user_room WHERE workspace_id = ? AND kind = ? ORDER BY name COLLATE NOCASE',
    [workspace.id, RoomKind.room],
  )
  const { data: labels } = useQuery<LabelOption>(
    `SELECT id, name, applies_to, group_id, workspace_id, audience, color, archived_at FROM label
     WHERE organisation_id = ? AND (workspace_id IS NULL OR workspace_id = ?) ORDER BY position, name`,
    [workspace.organisation_id, workspace.id],
  )
  const activeLabels = labels.filter((label) => !label.archived_at)

  return {
    rooms,
    labels,
    peopleLabels: activeLabels.filter((label) => label.applies_to === LabelAppliesTo.people),
    roomLabels: activeLabels.filter((label) => label.applies_to === LabelAppliesTo.rooms),
  }
}

export default useWorkspaceOptions
