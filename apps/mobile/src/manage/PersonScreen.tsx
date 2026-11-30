import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import can from '@jalwa/shared/permissions/can'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import SlipSheet, { type Slip } from './SlipSheet.tsx'
import useWorkspaceMembers from './useWorkspaceMembers.ts'
import {
  healthWordsOf,
  isSuspended,
  isOwner,
  labelChangeWordsOf,
  roleWordsOf,
  type WorkspaceMember,
} from './workspaceMembers.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Button from '../components/Button.tsx'
import { formatShortWhen } from '../components/dateTime.ts'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingRow, type SettingSection } from '../components/SettingsView.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const NOBODY = 'nobody'

const RenameSheet = ({
  member,
  visible,
  onClose,
}: {
  member: WorkspaceMember
  visible: boolean
  onClose: () => void
}) => {
  const theme = useTheme()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const [name, setName] = useState(member.name ?? '')
  const [preferredName, setPreferredName] = useState(member.preferred_name ?? '')
  const [title, setTitle] = useState(member.title ?? '')
  const { run, busy, error } = useAction()

  const handleSave = () =>
    run(async () => {
      await request(`/organisations/${workspace.organisationId}/members/${member.id}/profile`, {
        method: 'PUT',
        body: { name: name.trim(), preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      onClose()
    })

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Name and title</Text>
        <TextField testID='person-name-field' label='Full name' value={name} onChangeText={setName} />
        <TextField label='Name they go by' value={preferredName} onChangeText={setPreferredName} />
        <TextField label='Title' value={title} onChangeText={setTitle} />
        <ErrorText message={error} />
        <Button
          testID='person-name-save'
          label='Save'
          busy={busy}
          disabled={!name.trim()}
          onPress={() => void handleSave()}
        />
      </View>
    </Sheet>
  )
}

const Person = ({
  member,
  members,
  reload,
}: {
  member: WorkspaceMember
  members: WorkspaceMember[]
  reload: () => Promise<void>
}) => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [isRenaming, setRenaming] = useState(false)
  const [slip, setSlip] = useState<Slip | null>(null)
  // The labels as last set here, as the list is read again only once the change is saved
  const [labelIds, setLabelIds] = useState(member.label_ids)
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  } as const
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisationId } as const
  const isMe = member.id === session?.userId
  const name = member.preferred_name ?? member.name ?? 'them'
  const health = healthWordsOf(member)

  const change = async (what: string, path: string, init: { method: 'POST' | 'PUT' | 'DELETE'; body?: unknown }) => {
    try {
      await request(path, init)
      await reload()
    } catch (error) {
      console.warn(`[MANAGE] Could not ${what}`, error)
      Alert.alert(`Couldn’t ${what}`, error instanceof Error ? error.message : 'Try again.')
    }
  }

  const confirm = (title: string, message: string, verb: string, onConfirm: () => void) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: verb, style: 'destructive', onPress: onConfirm },
    ])
  }

  // Says first what the change does to their rooms, as a label can add someone to many
  const handleLabel = async (labelId: string, isOn: boolean) => {
    const next = isOn ? [...labelIds, labelId] : labelIds.filter((id) => id !== labelId)
    try {
      const { people } = await request<{ people: { joins: number; leaves: number }[] }>(
        `/workspaces/${workspace.id}/members/bulk`,
        {
          method: 'POST',
          body: {
            userIds: [member.id],
            addLabelIds: isOn ? [labelId] : [],
            removeLabelIds: isOn ? [] : [labelId],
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
            onPress: () => {
              setLabelIds(next)
              void change('change the labels', `/workspaces/${workspace.id}/members/${member.id}/labels`, {
                method: 'PUT',
                body: { labelIds: next },
              })
            },
          },
        ],
      )
    } catch (error) {
      Alert.alert('Couldn’t check the label', error instanceof Error ? error.message : 'Try again.')
    }
  }

  const handleResetPassword = () => {
    confirm(
      `Reset ${name}’s password?`,
      'Their old password stops working, and they’re signed out everywhere. You get a new slip to give them.',
      'Reset password',
      () => {
        request<{ slip: Slip }>(`/organisations/${workspace.organisationId}/members/${member.id}/password-reset`, {
          method: 'POST',
        })
          .then((result) => {
            setSlip(result.slip)
          })
          .catch((error: unknown) => {
            Alert.alert('Couldn’t reset the password', error instanceof Error ? error.message : 'Try again.')
          })
      },
    )
  }

  const handleLookedAfterBy = (mainUserId: string) => {
    if (mainUserId === NOBODY) {
      void change('unlink the accounts', `/workspaces/${workspace.id}/links/${member.id}`, { method: 'DELETE' })
      return
    }
    void change('link the accounts', `/workspaces/${workspace.id}/links`, {
      method: 'POST',
      body: { linkedUserId: member.id, mainUserId },
    })
  }

  const accountRows: SettingRow[] = [
    {
      type: 'link',
      key: 'rename',
      icon: 'create-outline',
      label: 'Name and title',
      detail: [member.name, member.title].filter(Boolean).join(' · '),
      onPress: () => {
        setRenaming(true)
      },
    },
    {
      type: 'link',
      key: 'password',
      icon: 'key-outline',
      label: 'Reset password',
      detail: 'Gives you a new sign-in slip',
      onPress: handleResetPassword,
    },
    ...(can(actor, 'member.link', workspaceTarget)
      ? [
          {
            type: 'picker' as const,
            key: 'looked-after-by',
            icon: 'people-outline' as const,
            label: 'Looked after by',
            value: member.linked_to_user_id ?? NOBODY,
            options: [
              { label: 'Nobody', value: NOBODY },
              ...members
                .filter((each) => !each.managed && !isSuspended(each))
                .map((each) => ({ label: each.name ?? 'Someone', value: each.id })),
            ],
            onChange: handleLookedAfterBy,
          },
        ]
      : []),
  ]

  const sections: SettingSection[] = [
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
              value: labelIds.includes(label.id),
              onChange: (value) => {
                void handleLabel(label.id, value)
              },
            })),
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
    {
      key: 'actions',
      rows: [
        ...(!isMe && !isOwner(member) && can(actor, 'organisation.manage_owners', organisationTarget)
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
                    () => {
                      void change('make them an owner', `/organisations/${workspace.organisationId}/owners`, {
                        method: 'POST',
                        body: { userId: member.id },
                      })
                    },
                  )
                },
              },
            ]
          : []),
        ...(!isMe && can(actor, 'member.suspend', organisationTarget)
          ? [
              {
                type: 'link' as const,
                key: 'suspend',
                icon: 'lock-closed-outline' as const,
                label: isSuspended(member) ? 'Let back in' : 'Suspend',
                destructive: !isSuspended(member),
                onPress: () => {
                  const path = `/organisations/${workspace.organisationId}/members/${member.id}/suspension`
                  if (isSuspended(member)) {
                    void change('let them back in', path, { method: 'DELETE' })
                    return
                  }
                  confirm(
                    `Suspend ${name}?`,
                    'They’re signed out and can’t sign in until you let them back in.',
                    'Suspend',
                    () => {
                      void change('suspend them', path, { method: 'PUT' })
                    },
                  )
                },
              },
            ]
          : []),
        ...(!isMe && can(actor, 'member.remove', workspaceTarget)
          ? [
              {
                type: 'link' as const,
                key: 'remove',
                icon: 'person-remove-outline' as const,
                label: `Remove from ${workspace.name}`,
                destructive: true,
                onPress: () => {
                  confirm(`Remove ${name} from ${workspace.name}?`, 'They leave every room in it.', 'Remove', () => {
                    request(`/workspaces/${workspace.id}/members/${member.id}`, { method: 'DELETE' })
                      .then(() => {
                        router.back()
                      })
                      .catch((error: unknown) => {
                        Alert.alert('Couldn’t remove them', error instanceof Error ? error.message : 'Try again.')
                      })
                  })
                },
              },
            ]
          : []),
      ],
    },
  ].filter((section) => section.rows.length > 0)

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
      {member.managed && (
        <RenameSheet
          key={member.name}
          member={member}
          visible={isRenaming}
          onClose={() => {
            setRenaming(false)
            void reload()
          }}
        />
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
 * their people labels, each change saying first what it does to their rooms; a managed account's name, password and
 * who looks after it; and making them an owner, suspending them or removing them.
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
  form: { gap: 12, paddingBottom: 16 },
  sheetTitle: { fontSize: 20, fontWeight: '700' },
  gone: { padding: 24, textAlign: 'center' },
})
