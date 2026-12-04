import type { LabelGroupRow } from '@jalwa/client/queries/selectLabelGroups'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'

// Far enough apart to tell as dots, and dark or light enough to read on both themes
export const LABEL_COLORS = [
  { name: 'Blue', value: '#2563eb' },
  { name: 'Teal', value: '#0891b2' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Red', value: '#dc2626' },
  { name: 'Pink', value: '#db2777' },
  { name: 'Purple', value: '#7c3aed' },
  { name: 'Grey', value: '#6b7280' },
]

// A form's choice of what a new label or group is for, and where it is used
export const APPLIES_TO_OPTIONS = [
  { id: LabelAppliesTo.people, name: 'People' },
  { id: LabelAppliesTo.rooms, name: 'Rooms' },
]
export const EVERY_WORKSPACE = 'organisation'
export const SCOPE_OPTIONS = [
  { id: 'workspace', name: 'This workspace' },
  { id: EVERY_WORKSPACE, name: 'Every workspace' },
]

export type LabelSection = {
  key: string
  // Null for the labels in no group
  group: LabelGroupRow | null
  appliesTo: LabelAppliesTo
  labels: LabelRow[]
}

/**
 * The labels in use as the Labels screen lists them: each group with its labels, then the people labels and the room
 * labels in no group, where there are any, then archived groups.
 */
export const labelSectionsOf = (labels: LabelRow[], groups: LabelGroupRow[]): LabelSection[] => {
  const active = labels.filter((label) => !label.archived_at)
  const sectionOf = (group: LabelGroupRow): LabelSection => ({
    key: group.id,
    group,
    appliesTo: group.applies_to,
    labels: active.filter((label) => label.group_id === group.id),
  })
  const ungrouped = [LabelAppliesTo.people, LabelAppliesTo.rooms].map((appliesTo): LabelSection => ({
    key: `no-group-${appliesTo}`,
    group: null,
    appliesTo,
    labels: active.filter((label) => !label.group_id && label.applies_to === appliesTo),
  }))

  return [
    ...groups.filter((group) => !group.archived_at).map(sectionOf),
    ...ungrouped.filter((section) => section.labels.length > 0),
    ...groups.filter((group) => group.archived_at).map(sectionOf),
  ]
}

// What an admin should know about a label at a glance, such as "Admins only · every workspace"
export const labelWordsOf = (label: Pick<LabelRow, 'audience' | 'workspace_id'>) =>
  [label.audience === LabelAudience.admins && 'Admins only', !label.workspace_id && 'Every workspace']
    .filter(Boolean)
    .join(' · ') || undefined

// What a group is for, under its labels, such as "For people, who have one at most. Used in every workspace."
export const groupWordsOf = (group: Pick<LabelGroupRow, 'applies_to' | 'selection' | 'workspace_id'>) => {
  const things = group.applies_to === LabelAppliesTo.people ? 'people, who' : 'rooms, which'
  const count = group.selection === LabelSelection.one ? 'one at most' : 'any number'
  return `For ${things} have ${count}.${group.workspace_id ? '' : ' Used in every workspace.'}`
}

/**
 * The groups a label can be in: for the same kind of thing and used in the same place, as the backend refuses any
 * other. Archived ones take no more labels, so only the one it's in already stays.
 */
export const groupsForLabel = (
  groups: LabelGroupRow[],
  {
    appliesTo,
    workspaceId,
    groupId,
  }: { appliesTo: LabelAppliesTo; workspaceId: string | null; groupId: string | null },
) =>
  groups.filter(
    (group) =>
      group.id === groupId ||
      (!group.archived_at && group.applies_to === appliesTo && group.workspace_id === workspaceId),
  )

/**
 * Only what changed, as PATCH takes. A label's audience or group sent again would have the backend bring every copy of
 * it in step for nothing, and an archived group sent again is refused.
 */
export const changedOf = <Values extends Record<string, unknown>>(before: Values, after: Values): Partial<Values> => {
  const changed: Partial<Values> = {}
  for (const key of Object.keys(after) as (keyof Values)[]) {
    if (after[key] !== before[key]) changed[key] = after[key]
  }
  return changed
}
