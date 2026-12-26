import {
  isBehind,
  problemWhenOf,
  problemWordsOf,
  type StatusCheck,
  statusChecklistOf,
} from '@jalwa/client/memberDevices'
import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import { DevicePlatform } from '@jalwa/shared/devices'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import can from '@jalwa/shared/permissions/can'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import AddEmailSheet from './AddEmailSheet.tsx'
import AddToWorkspaceSheet from './AddToWorkspaceSheet.tsx'
import RenameSheet from './RenameSheet.tsx'
import SlipSheet, { type Slip } from './SlipSheet.tsx'
import usePersonStatus from './usePersonStatus.ts'
import useWorkspaceMembers from './useWorkspaceMembers.ts'
import useWorkspaceRoles from './useWorkspaceRoles.ts'
import {
  canBeOwner,
  canBeRemoved,
  canBeSuspended,
  healthWordsOf,
  isOwner,
  isSuspended,
  labelChangeWordsOf,
  mainAccountsOf,
  nextLabelIdsOf,
  roleWordsOf,
  type WorkspaceMember,
} from '@jalwa/client/workspaceMembers'
import { changesPasswordOf, roleDescriptionOf, rolesToGiveOf } from '@jalwa/client/rolesToGive'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import { formatShortWhen } from '@jalwa/client/dateTime'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import { afterSheetCloses } from '../components/Sheet.tsx'
import SettingsView, { type SettingRow, type SettingSection } from '../components/SettingsView.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace, type Workspace } from '../workspace/WorkspaceContext.tsx'

const NOBODY = 'nobody'

type Method = 'POST' | 'PUT' | 'DELETE'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Try again.')

// Asks before a change that's hard to take back, with the change as the red button
const confirm = (title: string, message: string, verb: string, onConfirm: () => Promise<unknown>) => {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: verb, style: 'destructive', onPress: () => void onConfirm() },
  ])
}

const PLATFORM_NAMES = { [DevicePlatform.ios]: 'iPhone', [DevicePlatform.android]: 'Android' } satisfies Record<
  DevicePlatform,
  string
>

const TONE_ICONS = {
  good: 'checkmark-circle',
  warning: 'alert-circle',
  bad: 'close-circle',
} as const satisfies Record<StatusCheck['tone'], string>

type Props = { member: WorkspaceMember; members: WorkspaceMember[]; reload: () => Promise<void> }

const Person = ({ member, members, reload }: Props) => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace, workspaces } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const { peopleLabels, groups } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [isRenaming, setRenaming] = useState(false)
  const [isAddingEmail, setAddingEmail] = useState(false)
  const [isAddingToWorkspace, setAddingToWorkspace] = useState(false)
  const [slip, setSlip] = useState<Slip | null>(null)
  const [isResetting, setResetting] = useState(false)
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  } as const
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisationId } as const
  const isMe = member.id === session?.userId
  const name = member.preferred_name ?? member.name ?? 'them'
  const health = healthWordsOf(member)
  const status = usePersonStatus(workspace.id, member.id)
  const toneColors = { good: theme.success, warning: theme.warning, bad: theme.danger } satisfies Record<
    StatusCheck['tone'],
    string
  >
  const main = members.find(({ id }) => id === member.linked_to_user_id)
  const roles = useWorkspaceRoles(workspace.id)

  // The organisation's other workspaces the admin runs, split by whether the person is in them
  const otherWorkspaces = workspaces.filter(
    ({ id, organisationId }) =>
      id !== workspace.id &&
      organisationId === workspace.organisationId &&
      can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: id }),
  )
  const alsoIn = otherWorkspaces.filter(({ id }) => member.workspace_ids.includes(id))
  const canBeAddedTo = isSuspended(member) ? [] : otherWorkspaces.filter(({ id }) => !member.workspace_ids.includes(id))

  // Every change reads the people again after, so the screen shows what the server holds, even after a refusal
  const change = async (what: string, path: string, init: { method: Method; body?: unknown }) => {
    try {
      await request(path, init)
      return true
    } catch (error) {
      console.warn(`[MANAGE] Could not ${what}`, error)
      Alert.alert(`Couldn’t ${what}`, messageOf(error))
      return false
    } finally {
      await reload()
    }
  }

  const handleAddToWorkspace = async (added: Workspace) => {
    const isAdded = await change(`add them to ${added.name}`, `/workspaces/${added.id}/managed-accounts/${member.id}`, {
      method: 'PUT',
      body: { fromWorkspaceId: workspace.id },
    })
    if (isAdded) {
      Alert.alert(`${name} is in ${added.name} now`, `Switch to ${added.name} to add them to its other rooms.`)
    }
  }

  // Says first what the change does to their rooms, as a label can bring someone into many
  const handleLabel = async (labelId: string, isOn: boolean) => {
    const inUse = { labels: peopleLabels, groups: groups.filter((group) => group.applies_to === LabelAppliesTo.people) }
    const next = nextLabelIdsOf(member.label_ids, { labelId, isOn }, inUse)
    const usable = nextLabelIdsOf(member.label_ids, { labelId, isOn: false }, inUse)
    try {
      const { people } = await request<{ people: { joins: number; leaves: number }[] }>(
        `/workspaces/${workspace.id}/members/bulk`,
        {
          method: 'POST',
          body: {
            userIds: [member.id],
            addLabelIds: isOn ? [labelId] : [],
            removeLabelIds: [...usable, ...(isOn ? [] : [labelId])].filter((id) => !next.includes(id)),
            preview: true,
          },
        },
      )
      const label = peopleLabels.find(($label) => $label.id === labelId)?.name ?? 'the label'
      Alert.alert(
        isOn ? `Give ${name} ${label}?` : `Take ${label} off ${name}?`,
        `${labelChangeWordsOf(name, people[0] ?? { joins: 0, leaves: 0 })}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: isOn ? 'Give the label' : 'Take it off',
            onPress: () =>
              void change('change the labels', `/workspaces/${workspace.id}/members/${member.id}/labels`, {
                method: 'PUT',
                body: { labelIds: next },
              }),
          },
        ],
      )
    } catch (error) {
      Alert.alert('Couldn’t check the label', messageOf(error))
    }
  }

  const handleResetPassword = () => {
    confirm(
      `Reset ${name}’s password?`,
      'Their old password stops working, and they’re signed out everywhere. You get a new slip to give them.',
      'Reset password',
      async () => {
        // A second tap would make another password, and lose the first slip
        if (isResetting) return
        setResetting(true)
        try {
          const result = await request<{ slip: Slip }>(
            `/organisations/${workspace.organisationId}/members/${member.id}/password-reset`,
            { method: 'POST' },
          )
          setSlip(result.slip)
        } catch (error) {
          Alert.alert('Couldn’t reset the password', messageOf(error))
        } finally {
          setResetting(false)
        }
      },
    )
  }

  // The backend links an account to one person at a time, so a new one unlinks the old first
  const handleLookedAfterBy = async (mainUserId: string) => {
    const linksPath = `/workspaces/${workspace.id}/links`
    if (member.linked_to_user_id) {
      await change('unlink the accounts', `${linksPath}/${member.id}`, { method: 'DELETE' })
    }
    if (mainUserId === NOBODY) return
    await change('link the accounts', linksPath, { method: 'POST', body: { linkedUserId: member.id, mainUserId } })
  }

  const handleRemove = () => {
    confirm(`Remove ${name} from ${workspace.name}?`, 'They leave every room in it.', 'Remove', async () => {
      try {
        await request(`/workspaces/${workspace.id}/members/${member.id}`, { method: 'DELETE' })
        router.back()
      } catch (error) {
        Alert.alert('Couldn’t remove them', messageOf(error))
      }
    })
  }

  // Keep in step with updateMemberProfile on the backend, which also leaves people in another organisation to themselves
  const canRename =
    can(actor, 'member.manage_accounts', workspaceTarget) &&
    (!isOwner(member) || can(actor, 'organisation.manage_owners', organisationTarget))

  // An account given an email keeps its link, so whoever runs the workspace can still change it
  const lookedAfterRows: SettingRow[] = can(actor, 'member.link', workspaceTarget)
    ? [
        {
          type: 'picker',
          key: 'looked-after-by',
          icon: 'people-outline',
          label: 'Looked after by',
          value: member.linked_to_user_id ?? NOBODY,
          options: [
            { label: 'Nobody', value: NOBODY },
            ...mainAccountsOf(members, member).map((each) => ({ label: each.name ?? 'Someone', value: each.id })),
          ],
          onChange: (value: string) => {
            void handleLookedAfterBy(value)
          },
        },
      ]
    : []

  const accountRows: SettingRow[] = [
    {
      type: 'link',
      key: 'password',
      icon: 'key-outline',
      label: isResetting ? 'Resetting the password…' : 'Reset password',
      detail: 'Gives you a new sign-in slip',
      onPress: handleResetPassword,
    },
    {
      type: 'link',
      key: 'email',
      icon: 'mail-outline',
      label: 'Add an email address',
      detail: 'They sign in with it from then on',
      onPress: () => {
        setAddingEmail(true)
      },
    },
    ...lookedAfterRows,
    ...(canBeAddedTo.length > 0
      ? [
          {
            type: 'link' as const,
            key: 'add-to-workspace',
            icon: 'business-outline' as const,
            label: 'Add to another workspace',
            onPress: () => {
              setAddingToWorkspace(true)
            },
          },
        ]
      : []),
  ]

  const roleChoices =
    !isMe && !isOwner(member) && roles && can(actor, 'member.set_role', workspaceTarget)
      ? rolesToGiveOf(actor, workspace.id, roles, member).filter(({ isDisabled }) => !isDisabled)
      : []

  const handleRole = (roleId: string) => {
    const role = roles?.find((each) => each.id === roleId)
    if (!role || roleId === member.role_id) return
    confirm(
      `Make ${name} ${role.name}?`,
      [
        roleDescriptionOf(role),
        changesPasswordOf(member, role) && 'Their password changes too, so you get a new slip to give them.',
      ]
        .filter(Boolean)
        .join(' '),
      'Change role',
      async () => {
        try {
          // A managed account given a role that allows more gets a new password, on a slip
          const result = await request<{ slip: Slip } | null>(`/workspaces/${workspace.id}/members/${member.id}/role`, {
            method: 'PUT',
            body: { roleId },
          })
          if (result) setSlip(result.slip)
        } catch (error) {
          Alert.alert('Couldn’t change their role', messageOf(error))
        } finally {
          await reload()
        }
      },
    )
  }

  const handleRemoveOwner = () => {
    confirm(
      `Stop ${name} being an owner?`,
      'They stay an admin of every workspace. You can change that on their page in each one.',
      'Remove as owner',
      () =>
        change('stop them being an owner', `/organisations/${workspace.organisationId}/owners/${member.id}`, {
          method: 'DELETE',
        }),
    )
  }

  const suspensionPath = `/organisations/${workspace.organisationId}/members/${member.id}/suspension`
  const actionRows: SettingRow[] = [
    ...(roleChoices.length > 1
      ? [
          {
            type: 'picker' as const,
            key: 'role',
            icon: 'people-circle-outline' as const,
            label: 'Role',
            value: member.role_id ?? '',
            options: roleChoices.map(({ role }) => ({ label: role.name, value: role.id })),
            onChange: handleRole,
          },
        ]
      : []),
    ...(!isMe && isOwner(member) && can(actor, 'organisation.manage_owners', organisationTarget)
      ? [
          {
            type: 'link' as const,
            key: 'remove-owner',
            icon: 'key-outline' as const,
            label: 'Remove as owner',
            onPress: handleRemoveOwner,
          },
        ]
      : []),
    ...(!isMe && !isOwner(member) && canBeOwner(member) && can(actor, 'organisation.manage_owners', organisationTarget)
      ? [
          {
            type: 'link' as const,
            key: 'owner',
            icon: 'key-outline' as const,
            label: 'Make owner',
            onPress: () => {
              confirm(
                `Make ${name} an owner?`,
                'Owners run the whole organisation, every workspace in it.',
                'Make owner',
                () =>
                  change('make them an owner', `/organisations/${workspace.organisationId}/owners`, {
                    method: 'POST',
                    body: { userId: member.id },
                  }),
              )
            },
          },
        ]
      : []),
    ...(!isMe && canBeSuspended(member) && can(actor, 'member.suspend', organisationTarget)
      ? [
          {
            type: 'link' as const,
            key: 'suspend',
            icon: 'lock-closed-outline' as const,
            label: isSuspended(member) ? 'Let back in' : 'Suspend',
            destructive: !isSuspended(member),
            onPress: () => {
              if (isSuspended(member)) {
                void change('let them back in', suspensionPath, { method: 'DELETE' })
                return
              }
              confirm(
                `Suspend ${name}?`,
                'They’re signed out and can’t sign in until you let them back in.',
                'Suspend',
                () => change('suspend them', suspensionPath, { method: 'PUT' }),
              )
            },
          },
        ]
      : []),
    ...(!isMe && canBeRemoved(member) && can(actor, 'member.remove', workspaceTarget)
      ? [
          {
            type: 'link' as const,
            key: 'remove',
            icon: 'person-remove-outline' as const,
            label: `Remove from ${workspace.name}`,
            destructive: true,
            onPress: handleRemove,
          },
        ]
      : []),
  ]

  const sections: SettingSection[] = [
    ...(status
      ? [
          {
            key: 'status',
            title: 'Status',
            rows: statusChecklistOf(status, {
              hasEmail: member.email !== null || Boolean(member.has_digest_email),
            }).map((check): SettingRow => ({
              type: 'link',
              key: `check-${check.label}`,
              icon: TONE_ICONS[check.tone],
              iconColor: toneColors[check.tone],
              label: check.label,
              detail: check.detail,
            })),
          },
        ]
      : []),
    ...(status && status.devices.length > 0
      ? [
          {
            key: 'phones',
            title: 'Phones',
            rows: status.devices.map((device): SettingRow => ({
              type: 'link',
              key: `device-${device.id}`,
              icon: 'phone-portrait-outline',
              label: `${PLATFORM_NAMES[device.platform]} · ${device.app_version}${isBehind(device, status.newestVersions) ? ' (older)' : ''}`,
              detail: [
                device.notifications_allowed && device.has_push_token ? 'Notifications on' : 'Notifications off',
                `opened ${formatShortWhen(new Date(device.last_seen_at), new Date())}`,
              ].join(' · '),
            })),
          },
        ]
      : []),
    ...(status && status.devices.some((device) => (device.problems ?? []).length > 0)
      ? [
          {
            key: 'problems',
            title: 'Problems this week',
            footer: 'What went wrong in the app on their phones, as the phones reported it.',
            rows: status.devices.flatMap((device) =>
              (device.problems ?? []).map((problem, index): SettingRow => ({
                type: 'link',
                key: `problem-${device.id}-${index}`,
                icon: 'alert-circle',
                label: problemWordsOf(problem.kind),
                detail: [
                  `${PLATFORM_NAMES[device.platform]} · ${problem.app_version} · ${problemWhenOf(problem)}`,
                  problem.message,
                ].join('\n'),
              })),
            ),
          },
        ]
      : []),
    ...(can(actor, 'label.manage', workspaceTarget) && peopleLabels.length > 0
      ? [
          {
            key: 'labels',
            title: 'Labels',
            footer: 'People labels add them to every room the label is on.',
            rows: peopleLabels.map((label): SettingRow => ({
              type: 'toggle',
              key: `label-${label.id}`,
              label: label.name,
              value: member.label_ids.includes(label.id),
              onChange: (value) => {
                void handleLabel(label.id, value)
              },
            })),
          },
        ]
      : []),
    ...(canRename
      ? [
          {
            key: 'name',
            rows: [
              {
                type: 'link' as const,
                key: 'rename',
                icon: 'create-outline' as const,
                label: 'Name and title',
                detail: [member.name, member.preferred_name && `goes by ${member.preferred_name}`, member.title]
                  .filter(Boolean)
                  .join(' · '),
                onPress: () => {
                  setRenaming(true)
                },
              },
            ],
          },
        ]
      : []),
    ...(member.managed && can(actor, 'member.manage_accounts', workspaceTarget)
      ? [
          {
            key: 'account',
            title: 'Managed account',
            footer: `Signs in as ${member.username ?? 'their username'}.`,
            rows: accountRows,
          },
        ]
      : []),
    ...(!member.managed && member.linked_to_user_id && lookedAfterRows.length > 0
      ? [{ key: 'looked-after-by', rows: lookedAfterRows }]
      : []),
    ...(actionRows.length > 0 ? [{ key: 'actions', rows: actionRows }] : []),
  ]

  const header = (
    <View style={styles.header}>
      <Avatar name={member.name ?? '?'} size={72} />
      <Text testID='person-name' style={[styles.name, { color: theme.text }]}>
        {member.name ?? 'Deleted user'}
      </Text>
      <Text style={{ color: theme.textMuted }}>{roleWordsOf(member)}</Text>
      {(member.email ?? member.username) && (
        <Text style={{ color: theme.textMuted }}>{member.email ?? `@${member.username}`}</Text>
      )}
      <Text style={{ color: health ? theme.danger : theme.textMuted }}>
        {health ?? 'Gets messages'}
        {member.health.lastSeenAt && ` · seen ${formatShortWhen(new Date(member.health.lastSeenAt), new Date())}`}
      </Text>
      {alsoIn.length > 0 && (
        <Text style={{ color: theme.textMuted }}>Also in {alsoIn.map((each) => each.name).join(', ')}</Text>
      )}
      {member.expires_at && (
        <Text style={{ color: theme.textMuted }}>
          Guest until {formatShortWhen(new Date(member.expires_at), new Date())}
        </Text>
      )}
    </View>
  )

  return (
    <>
      <SettingsView header={header} sections={sections} />
      {canRename && (
        <RenameSheet
          key={[member.name, member.preferred_name, member.title].join('|')}
          member={member}
          visible={isRenaming}
          onClose={() => {
            setRenaming(false)
            void reload()
          }}
        />
      )}
      {member.managed && (
        <>
          <AddEmailSheet
            member={member}
            visible={isAddingEmail}
            onClose={() => {
              setAddingEmail(false)
            }}
            onAdded={() => {
              setAddingEmail(false)
              void reload()
            }}
          />
          <AddToWorkspaceSheet
            name={name}
            mainName={main ? (main.preferred_name ?? main.name) : null}
            workspaces={canBeAddedTo}
            visible={isAddingToWorkspace}
            onPick={(picked) => {
              setAddingToWorkspace(false)
              afterSheetCloses(() => void handleAddToWorkspace(picked))
            }}
            onClose={() => {
              setAddingToWorkspace(false)
            }}
          />
        </>
      )}
      <SlipSheet
        name={name}
        slip={slip}
        onClose={() => {
          setSlip(null)
        }}
      />
    </>
  )
}

/**
 * A person in the workspace, for its admins: their role and whether they get messages, then what an admin can change:
 * their people labels, each change saying first what it does to their rooms; a managed account's name, password, who
 * looks after it and which workspaces it is in; and giving them another role, making them an owner or stopping that,
 * suspending them or removing them, where the backend allows it.
 */
const PersonScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { userId } = useLocalSearchParams<{ userId: string }>()
  const { workspace } = useWorkspace()
  const { members, error, reload } = useWorkspaceMembers(workspace.id)
  const member = members?.find((each) => each.id === userId)

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='person-back' title={member?.name ?? 'Person'} onBack={router.back} />
      <ErrorText message={error} />
      {member && members && <Person key={member.id} member={member} members={members} reload={reload} />}
      {members && !member && (
        <Text style={[styles.gone, { color: theme.textMuted }]}>They’re no longer in {workspace.name}.</Text>
      )}
    </View>
  )
}

export default PersonScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { alignItems: 'center', gap: 4, paddingVertical: 12 },
  name: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  gone: { padding: 24, textAlign: 'center' },
})
