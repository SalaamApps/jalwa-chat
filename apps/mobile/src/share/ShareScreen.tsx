import useActor from '@jalwa/hooks/useActor'
import useRoomList from '@jalwa/hooks/useRoomList'
import can from '@jalwa/shared/permissions/can'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { clearShare, holdShare } from './pendingShare.ts'
import { sharedContentOf, sharedSummaryOf } from './sharedContent.ts'
import { useSession } from '../auth/SessionContext.tsx'
import useAccountSummaries from '../auth/useAccountSummaries.ts'
import Avatar from '../components/Avatar.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

/**
 * Where something shared from another app goes: the account first when the phone has several, which asks for its lock
 * if it has one, then the workspace and the room, recent first. Rooms where you can't post, or send files when there are
 * files, are left out. The room opens with the files on its send screen, the text as their caption, or the text alone
 * in its composer, to look over before sending.
 */
const ShareScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { session, switchAccount } = useSession()
  const { locks } = useAppLock()
  const accounts = useAccountSummaries()
  const { workspace, workspaces, setWorkspaceId } = useWorkspace()
  const userId = session?.userId ?? ''
  const actor = useActor(userId)
  const { shareIntent, hasShareIntent, resetShareIntent } = useShareIntentContext()
  const content = useMemo(() => sharedContentOf(shareIntent), [shareIntent])
  const { data: rooms } = useRoomList({ userId, workspaceId: workspace.id })
  const [query, setQuery] = useState('')

  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const shownRooms = rooms.filter((room) => {
    const target = {
      type: 'room',
      organisationId: workspace.organisationId,
      workspaceId: workspace.id,
      roomId: room.room_id,
    } as const
    const action = room.post_permission === RoomPostPermission.admins ? 'message.post_in_broadcast' : 'message.post'
    const canSend =
      room.joined &&
      can(actor, action, target) &&
      (content.files.length === 0 ||
        can(actor, 'file.upload', { type: 'organisation', organisationId: workspace.organisationId }))
    const name = room.name.toLocaleLowerCase()
    // A hidden room shows only when searched for, as on the room list
    return canSend && (words.length > 0 ? words.every((word) => name.includes(word)) : !room.hidden)
  })

  // Leaving the screen, by Back, a swipe or Android's back, drops the share, unless it's to switch account, where this
  // screen opens again
  const isSwitchingAccount = useRef(false)
  // The package makes a new reset on each render, so the latest is kept for when the screen goes
  const latestReset = useRef(resetShareIntent)
  latestReset.current = resetShareIntent
  useEffect(
    () => () => {
      if (!isSwitchingAccount.current) latestReset.current()
    },
    [],
  )

  // Opens the room, or goes back to it when it's already open under this screen, which then takes what was shared
  const handlePick = (roomId: string) => {
    clearShare()
    holdShare({ userId, roomId, files: content.files, text: content.text })
    resetShareIntent()
    router.dismissTo({ pathname: '/room/[roomId]', params: { roomId } })
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='share-back' title='Share to' onBack={router.back} />
      <View style={styles.top}>
        <Text testID='share-summary' style={[styles.summary, { color: theme.text }]}>
          {hasShareIntent ? sharedSummaryOf(content) : 'Nothing to share'}
        </Text>
        {content.text !== '' && (
          <Text style={{ color: theme.textMuted }} numberOfLines={2}>
            {content.text}
          </Text>
        )}
        {content.leftOutCount > 0 && (
          <Text style={{ color: theme.danger }}>
            A message holds 10 files, so the first 10 go and {content.leftOutCount} are left out.
          </Text>
        )}
      </View>

      {accounts.length > 1 && (
        <View>
          <Text style={[styles.heading, { color: theme.textMuted }]}>Send as</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accounts}>
            {accounts.map((account) => (
              <Pressable
                key={account.userId}
                testID={`share-account-${account.name}`}
                accessibilityRole='button'
                accessibilityLabel={[account.name, locks.get(account.userId) && 'locked'].filter(Boolean).join(', ')}
                accessibilityState={{ selected: account.isOpen }}
                style={[styles.account, account.isOpen && { backgroundColor: theme.surface }]}
                onPress={() => {
                  // The other account asks for its lock, then this screen opens again in it
                  if (account.isOpen) return
                  isSwitchingAccount.current = true
                  switchAccount(account.userId)
                }}
              >
                <Avatar name={account.name} size={44} />
                <Text
                  style={[styles.accountName, { color: theme.text, fontWeight: account.isOpen ? '700' : '400' }]}
                  numberOfLines={2}
                >
                  {account.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {workspaces.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {workspaces.map((each) => (
            <Chip
              key={each.id}
              testID={`share-workspace-${each.name}`}
              label={each.name}
              isSelected={each.id === workspace.id}
              onPress={() => {
                setWorkspaceId(each.id)
              }}
            />
          ))}
        </ScrollView>
      )}

      <TextInput
        testID='share-search'
        accessibilityLabel='Search rooms'
        placeholder='Search rooms'
        placeholderTextColor={theme.textMuted}
        selectionColor={theme.accent}
        autoCorrect={false}
        clearButtonMode='while-editing'
        style={[styles.search, { color: theme.text, backgroundColor: theme.surface }]}
        value={query}
        onChangeText={setQuery}
      />
      <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
        {hasShareIntent &&
          shownRooms.map((room) => (
            <Pressable
              key={room.room_id}
              testID={`share-room-${room.name}`}
              accessibilityRole='button'
              accessibilityHint='Opens the room with what you are sharing'
              style={({ pressed }) => [
                styles.room,
                { borderBottomColor: theme.line },
                pressed && { backgroundColor: theme.pressed },
              ]}
              onPress={() => {
                handlePick(room.room_id)
              }}
            >
              <Avatar name={room.name} size={40} />
              <Text style={[styles.roomName, { color: theme.text }]} numberOfLines={1}>
                {room.name}
              </Text>
            </Pressable>
          ))}
        {hasShareIntent && shownRooms.length === 0 && (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No rooms you can send this to.</Text>
        )}
      </ScrollView>
    </View>
  )
}

export default ShareScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { paddingHorizontal: 16, paddingTop: 12, gap: 4 },
  summary: { fontSize: 17, fontWeight: '600' },
  heading: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  accounts: { gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  account: { alignItems: 'center', gap: 4, padding: 8, borderRadius: 12, width: 96 },
  accountName: { textAlign: 'center' },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  search: {
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 17,
    marginHorizontal: 16,
    marginVertical: 8,
  },
  room: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  roomName: { flex: 1, fontSize: 16, fontWeight: '600' },
  empty: { padding: 24, textAlign: 'center' },
})
