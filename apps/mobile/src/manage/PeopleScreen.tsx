import { LegendList } from '@legendapp/list/react-native'
import useActor from '@jalwa/hooks/useActor'
import useLabels from '@jalwa/hooks/useLabels'
import can from '@jalwa/shared/permissions/can'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import useWorkspaceMembers from './useWorkspaceMembers.ts'
import {
  healthWordsOf,
  type Invite,
  type PeopleFilter,
  peopleOf,
  roleChipsOf,
  roleWordsOf,
} from '@jalwa/client/workspaceMembers'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Button from '../components/Button.tsx'
import { formatShortWhen } from '@jalwa/client/dateTime'
import ErrorText from '../components/ErrorText.tsx'
import Icon from '../components/Icon.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// For an invite from a backend from before roles were given, which has only the role's name
const INVITE_ROLES: Record<string, string> = { admin: 'Admin', member: 'Standard user' }

const InviteRow = ({ invite, onWithdraw }: { invite: Invite; onWithdraw: () => void }) => {
  const theme = useTheme()
  return (
    <View style={[styles.row, { borderBottomColor: theme.line }]}>
      <View style={[styles.inviteIcon, { backgroundColor: theme.surface }]}>
        <Icon name='mail-outline' size={20} color={theme.textMuted} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {invite.email}
        </Text>
        <Text style={{ color: theme.textMuted }} numberOfLines={1}>
          {invite.role_name ?? INVITE_ROLES[invite.role] ?? 'Standard user'} · waiting until{' '}
          {formatShortWhen(new Date(invite.expires_at), new Date())}
        </Text>
      </View>
      <Pressable
        testID={`invite-withdraw-${invite.email}`}
        accessibilityRole='button'
        accessibilityLabel={`Withdraw the invite to ${invite.email}`}
        hitSlop={8}
        onPress={onWithdraw}
      >
        <Text style={{ color: theme.danger, fontWeight: '600' }}>Withdraw</Text>
      </Pressable>
    </View>
  )
}

/**
 * Everyone in the workspace, for its admins: a search, chips for invites, guests, suspended people, each role and each
 * people label, and a row each with their role and a chip when they may miss messages. A row opens the person.
 */
const PeopleScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const target = { type: 'workspace', organisationId: workspace.organisationId, workspaceId: workspace.id } as const
  const canInvite = can(actor, 'member.invite', target)
  const canMakeAccounts = can(actor, 'member.manage_accounts', target)
  const { members, invites, error, reload } = useWorkspaceMembers(workspace.id, { withInvites: canInvite })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PeopleFilter>('everyone')
  const people = useMemo(() => peopleOf(members ?? [], { query, filter }), [members, query, filter])
  const shownInvites = invites.filter((invite) => invite.email.toLocaleLowerCase().includes(query.toLocaleLowerCase()))

  const chips: { filter: PeopleFilter; label: string }[] = [
    { filter: 'everyone', label: 'Everyone' },
    ...(canInvite
      ? [{ filter: 'invites' as const, label: invites.length > 0 ? `Invites ${invites.length}` : 'Invites' }]
      : []),
    { filter: 'guests', label: 'Guests' },
    { filter: 'suspended', label: 'Suspended' },
    ...roleChipsOf(members ?? []),
    ...peopleLabels.map((label) => ({ filter: `label:${label.id}` as const, label: label.name })),
  ]

  const handleWithdraw = (invite: Invite) => {
    Alert.alert(`Withdraw the invite to ${invite.email}?`, 'The link in their email stops working.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: () => {
          const withdraw = async () => {
            try {
              await request(`/invites/${invite.id}`, { method: 'DELETE' })
              await reload()
            } catch (error) {
              Alert.alert('Couldn’t withdraw the invite', error instanceof Error ? error.message : 'Try again.')
            }
          }
          void withdraw()
        },
      },
    ])
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='people-back' title='People' onBack={router.back} />
      <View style={styles.top}>
        <TextInput
          testID='people-search'
          accessibilityLabel='Search people'
          placeholder='Search people'
          placeholderTextColor={theme.textMuted}
          selectionColor={theme.accent}
          autoCorrect={false}
          clearButtonMode='while-editing'
          style={[styles.search, { color: theme.text, backgroundColor: theme.surface }]}
          value={query}
          onChangeText={setQuery}
        />
        {(canInvite || canMakeAccounts) && (
          <View style={styles.actions}>
            {canInvite && (
              <View style={styles.action}>
                <Button
                  testID='people-invite'
                  label='Invite'
                  onPress={() => {
                    router.push('/manage/invite')
                  }}
                />
              </View>
            )}
            {canMakeAccounts && (
              <View style={styles.action}>
                <Button
                  testID='people-managed-account'
                  label='Make an account'
                  variant='plain'
                  onPress={() => {
                    router.push('/manage/managed-account')
                  }}
                />
              </View>
            )}
          </View>
        )}
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={styles.chips}
        >
          {chips.map((chip) => (
            <Chip
              key={chip.filter}
              testID={`people-filter-${chip.filter}`}
              label={chip.label}
              isSelected={filter === chip.filter}
              onPress={() => {
                setFilter(filter === chip.filter ? 'everyone' : chip.filter)
              }}
            />
          ))}
        </ScrollView>
      </View>
      <ErrorText message={error} />
      {filter === 'invites' ? (
        <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
          {shownInvites.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              onWithdraw={() => {
                handleWithdraw(invite)
              }}
            />
          ))}
          {shownInvites.length === 0 && (
            <Text style={[styles.empty, { color: theme.textMuted }]}>No invites waiting.</Text>
          )}
        </ScrollView>
      ) : (
        <LegendList
          style={styles.list}
          data={people}
          keyExtractor={(member) => member.id}
          estimatedItemSize={64}
          recycleItems
          // A row opens at the first tap, even while the search's keyboard is up
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
          ListEmptyComponent={
            members && <Text style={[styles.empty, { color: theme.textMuted }]}>No one matches.</Text>
          }
          renderItem={({ item: member }) => {
            const health = healthWordsOf(member)
            const role = roleWordsOf(member)
            return (
              <Pressable
                testID={`person-${member.name ?? member.id}`}
                accessibilityRole='button'
                accessibilityLabel={[member.name, role, health].filter(Boolean).join(', ')}
                style={({ pressed }) => [
                  styles.row,
                  { borderBottomColor: theme.line },
                  pressed && { backgroundColor: theme.pressed },
                ]}
                onPress={() => {
                  router.push({ pathname: '/manage/person/[userId]', params: { userId: member.id } })
                }}
              >
                <Avatar name={member.name ?? '?'} size={40} />
                <View style={styles.rowText}>
                  <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                    {member.name ?? 'Deleted user'}
                  </Text>
                  <Text style={{ color: theme.textMuted }} numberOfLines={1}>
                    {role}
                  </Text>
                </View>
                {health && (
                  <Text style={[styles.health, { color: theme.danger, borderColor: theme.danger }]}>{health}</Text>
                )}
              </Pressable>
            )
          }}
        />
      )}
    </View>
  )
}

export default PeopleScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  search: { minHeight: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  health: {
    fontSize: 12,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  inviteIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 24, textAlign: 'center' },
})
