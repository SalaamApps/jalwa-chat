import useUserProfile from '@jalwa/hooks/useUserProfile'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import AccountSheet from './AccountSheet.tsx'
import { useOpenSearch } from './SplitView.tsx'
import WorkspaceSheet from './WorkspaceSheet.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import type { SearchKind } from '@jalwa/client/searchItemsOf'
import useTheme from '../theme/useTheme.ts'
import { useAppUpdate } from '../updates/AppUpdateContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// The kind of result this tab's search puts first, if any
type Props = { searchFirst?: SearchKind }

/**
 * The same bar on every tab, as in Slack and Gmail: the workspace, the search of everything in it, then you. It sits
 * above the list rather than in it, so it stays put while the list scrolls.
 */
const TabHeader = ({ searchFirst }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace, workspaces, unread } = useWorkspace()
  const openSearch = useOpenSearch()
  const { profile } = useUserProfile(session?.userId ?? '')
  const { status: updateStatus } = useAppUpdate()
  const [shown, setShown] = useState<'workspaces' | 'account' | null>(null)
  const canSwitch = workspaces.length > 1
  const hasUnreadElsewhere = workspaces.some(
    ($workspace) => $workspace.id !== workspace.id && (unread.get($workspace.id)?.unreadRooms ?? 0) > 0,
  )

  const handleClose = () => {
    setShown(null)
  }

  return (
    <View style={styles.bar}>
      {/* Only someone in more than one workspace has anything to switch to */}
      {canSwitch && (
        <Pressable
          testID='tab-header-workspace'
          accessibilityRole='button'
          accessibilityLabel={`${workspace.name}, switch workspace`}
          accessibilityHint={hasUnreadElsewhere ? 'Another workspace has unread rooms' : undefined}
          onPress={() => {
            setShown('workspaces')
          }}
        >
          <Avatar name={workspace.name} shape='rounded' size={38} />
          {hasUnreadElsewhere && (
            <View style={[styles.unreadElsewhere, { backgroundColor: theme.accent, borderColor: theme.background }]} />
          )}
        </Pressable>
      )}
      <Pressable
        testID='tab-header-search'
        style={[styles.search, { backgroundColor: theme.surface }]}
        accessibilityRole='search'
        accessibilityLabel='Search'
        onPress={() => {
          openSearch({ first: searchFirst })
        }}
      >
        <Icon name='search' size={16} color={theme.textMuted} />
        <Text style={[styles.searchText, { color: theme.textMuted }]}>Search</Text>
      </Pressable>
      <Pressable
        testID='tab-header-account'
        accessibilityRole='button'
        accessibilityLabel='Your account and settings'
        accessibilityHint={updateStatus === 'none' ? undefined : 'An update is ready, in Settings'}
        onPress={() => {
          setShown('account')
        }}
      >
        <Avatar name={profile?.preferred_name ?? profile?.name ?? ''} size={38} />
        {updateStatus !== 'none' && (
          <View
            testID='tab-header-update-dot'
            style={[styles.unreadElsewhere, { backgroundColor: theme.accent, borderColor: theme.background }]}
          />
        )}
      </Pressable>
      <WorkspaceSheet visible={shown === 'workspaces'} onClose={handleClose} />
      <AccountSheet visible={shown === 'account'} onClose={handleClose} />
    </View>
  )
}

export default TabHeader

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  unreadElsewhere: { position: 'absolute', top: -3, right: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    height: 40,
  },
  searchText: { fontSize: 16 },
})
