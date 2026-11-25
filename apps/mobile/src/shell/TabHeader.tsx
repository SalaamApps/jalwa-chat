import useUserProfile from '@jalwa/hooks/useUserProfile'
import { useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import AccountSheet from './AccountSheet.tsx'
import WorkspaceSheet from './WorkspaceSheet.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  searchLabel: string
  search: string
  onSearch: (search: string) => void
  onSearchFocus?: (isFocused: boolean) => void
}

/**
 * The same bar on every tab, as in Slack and Gmail: the workspace, a search of this tab, then you. It sits above the
 * list rather than in it, so it stays put while the list scrolls.
 */
const TabHeader = ({ searchLabel, search, onSearch, onSearchFocus }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace, workspaces, unread } = useWorkspace()
  const { profile } = useUserProfile(session?.userId ?? '')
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
      <Pressable
        testID='tab-header-workspace'
        disabled={!canSwitch}
        accessibilityRole='button'
        accessibilityLabel={canSwitch ? `${workspace.name}, switch workspace` : workspace.name}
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
      <View style={[styles.search, { backgroundColor: theme.surface }]}>
        <Icon name='search' size={16} color={theme.textMuted} />
        <TextInput
          testID='tab-header-search'
          accessibilityLabel={searchLabel}
          style={[styles.searchInput, { color: theme.text }]}
          placeholder={searchLabel}
          placeholderTextColor={theme.textMuted}
          returnKeyType='search'
          clearButtonMode='while-editing'
          value={search}
          onChangeText={onSearch}
          onFocus={() => onSearchFocus?.(true)}
          onBlur={() => onSearchFocus?.(false)}
        />
      </View>
      <Pressable
        testID='tab-header-account'
        accessibilityRole='button'
        accessibilityLabel='Your account and settings'
        onPress={() => {
          setShown('account')
        }}
      >
        <Avatar name={profile?.preferred_name ?? profile?.name ?? ''} size={38} />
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
  searchInput: { flex: 1, fontSize: 16 },
})
