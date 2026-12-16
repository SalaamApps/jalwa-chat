import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceMember from '@jalwa/hooks/useWorkspaceMember'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import type { LabelRow } from '@jalwa/client/queries/selectLabels'
import { useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { groupWordsOf, type LabelSection, labelSectionsOf, labelWordsOf } from '@jalwa/client/labelSettings'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingRow, type SettingSection } from '../components/SettingsView.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const NOTHING = 'nothing'

const titleOf = ({ group, appliesTo }: LabelSection) => {
  if (!group) return appliesTo === LabelAppliesTo.people ? 'People labels in no group' : 'Room labels in no group'
  return group.archived_at ? `${group.name} (archived)` : group.name
}

/**
 * The workspace's labels for its admins, by group, with how the room list is grouped. Read from the phone, so it shows
 * offline and stays live; making and changing them needs the server. Labels used in every workspace are for owners to
 * change, so an admin only sees them.
 */
const LabelsScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const actor = useActor(userId)
  const { labels, groups } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { defaultGroupingIds } = useWorkspaceMember({ userId, workspaceId: workspace.id })
  const { run, error } = useAction()
  const groupingId = defaultGroupingIds[0] ?? NOTHING
  const groupingOptions = groups.filter(
    (group) => group.applies_to === LabelAppliesTo.rooms && (!group.archived_at || group.id === groupingId),
  )
  const archived = labels.filter((label) => label.archived_at)
  const canManageOrganisation = can(actor, 'label.manage_organisation', {
    type: 'organisation',
    organisationId: workspace.organisationId,
  })
  const canManage = (row: { workspace_id: string | null }) => row.workspace_id !== null || canManageOrganisation

  const labelRowOf = (label: LabelRow): SettingRow => ({
    type: 'link',
    key: label.id,
    icon: 'ellipse',
    iconColor: label.color ?? undefined,
    label: label.name,
    detail: labelWordsOf(label),
    onPress: canManage(label)
      ? () => {
          router.push({ pathname: '/manage/label', params: { labelId: label.id } })
        }
      : undefined,
  })

  const handleGrouping = (value: string) =>
    run(async () => {
      await request(`/workspaces/${workspace.id}/default-grouping`, {
        method: 'PUT',
        body: { groupIds: value === NOTHING ? [] : [value] },
      })
    })

  const sections: SettingSection[] = [
    {
      key: 'new',
      footer:
        'Labels on rooms sort them, and show on the room list. Labels on people show who they are. Put a people label on a room, and everyone who has it is in the room.',
      rows: [
        {
          type: 'link',
          key: 'new-label',
          icon: 'add-circle-outline',
          label: 'New label',
          onPress: () => {
            router.push('/manage/label')
          },
        },
        {
          type: 'link',
          key: 'new-group',
          icon: 'pricetags-outline',
          label: 'New group',
          onPress: () => {
            router.push('/manage/label-group')
          },
        },
      ],
    },
    ...(groupingOptions.length > 0
      ? [
          {
            key: 'room-list',
            title: 'Room list',
            footer: 'How everyone’s rooms are listed, unless they choose their own way in Settings.',
            rows: [
              {
                type: 'picker' as const,
                key: 'grouping',
                icon: 'options-outline' as const,
                label: 'Group rooms by',
                value: groupingId,
                options: [
                  { label: 'Nothing', value: NOTHING },
                  ...groupingOptions.map((group) => ({ label: group.name, value: group.id })),
                ],
                onChange: (value: string) => void handleGrouping(value),
              },
            ],
          },
        ]
      : []),
    ...labelSectionsOf(labels, groups).map((section): SettingSection => {
      const { key, group } = section
      return {
        key,
        title: titleOf(section),
        footer: group ? groupWordsOf(group) : undefined,
        rows: [
          ...section.labels.map(labelRowOf),
          ...(group && canManage(group)
            ? [
                {
                  type: 'link' as const,
                  key: `edit-${group.id}`,
                  icon: 'create-outline' as const,
                  label: `Edit ${group.name}`,
                  onPress: () => {
                    router.push({ pathname: '/manage/label-group', params: { groupId: group.id } })
                  },
                },
              ]
            : []),
        ],
      }
    }),
    ...(archived.length > 0 ? [{ key: 'archived', title: 'Archived labels', rows: archived.map(labelRowOf) }] : []),
  ]

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='labels-back' title='Labels' onBack={router.back} />
      <ErrorText message={error} />
      <SettingsView sections={sections} />
    </View>
  )
}

export default LabelsScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
})
