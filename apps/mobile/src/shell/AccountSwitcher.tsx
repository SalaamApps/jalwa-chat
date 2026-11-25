import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { useSession } from '../auth/SessionContext.tsx'
import useAccountSummaries, { type AccountRow } from '../auth/useAccountSummaries.ts'
import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // After switching, such as to close the sheet it is in
  onSwitched?: () => void
  onAdd: () => void
}

const OPEN_MS = 220
// Faces on the closed row; more show as a count
const FACES = 3

const AccountRowView = ({
  account,
  isLocked,
  onPress,
}: {
  account: AccountRow
  isLocked: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  const details = [account.signsInWith, account.isLinked && 'linked', isLocked && 'locked'].filter(Boolean).join(' · ')
  const unread = account.isOpen ? 0 : account.unreadRooms

  return (
    <Pressable
      testID={`account-row-${account.name}`}
      accessibilityRole='button'
      accessibilityLabel={[account.name, details, unread > 0 && `${unread} unread`].filter(Boolean).join(', ')}
      accessibilityState={{ selected: account.isOpen }}
      accessibilityHint={account.isOpen ? undefined : 'Switches to this account'}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.pressed }]}
      onPress={onPress}
    >
      <Avatar name={account.name} size={40} />
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {account.name}
        </Text>
        <Text style={{ color: theme.textMuted }} numberOfLines={1}>
          {details}
        </Text>
      </View>
      {unread > 0 && (
        <Text style={[styles.unread, { color: theme.onAccent, backgroundColor: theme.accent }]}>
          {unread === 1 ? '1 unread' : `${unread} unread`}
        </Text>
      )}
      {account.isOpen && <Icon name='checkmark' size={20} color={theme.accent} />}
    </Pressable>
  )
}

/**
 * Switch account, under your name: the other accounts' faces, and a tap opens the list of every account on the phone
 * with Add an account. Opening grows the list, turns the chevron and fades the faces. With one account, only Add.
 */
const AccountSwitcher = ({ onSwitched, onAdd }: Props) => {
  const theme = useTheme()
  const { switchAccount } = useSession()
  const { locks } = useAppLock()
  const accounts = useAccountSummaries()
  const others = accounts.filter((account) => !account.isOpen)
  const [isOpen, setIsOpen] = useState(false)
  const progress = useSharedValue(0)
  const listHeight = useSharedValue(0)

  const listStyle = useAnimatedStyle(() => ({ height: listHeight.value * progress.value }))
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }))
  const facesStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }))

  const addRow = (
    <Pressable
      testID='account-add'
      accessibilityRole='button'
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.pressed }]}
      onPress={onAdd}
    >
      <View style={[styles.addIcon, { backgroundColor: theme.surface }]}>
        <Icon name='person-add-outline' size={20} color={theme.text} />
      </View>
      <Text style={[styles.label, { color: theme.text }]}>Add an account</Text>
    </Pressable>
  )

  if (others.length === 0) return addRow

  const unreadElsewhere = others.reduce((total, account) => total + account.unreadRooms, 0)

  return (
    <View>
      <Pressable
        testID='account-switch'
        accessibilityRole='button'
        accessibilityState={{ expanded: isOpen }}
        accessibilityHint={unreadElsewhere > 0 ? `${unreadElsewhere} unread in your other accounts` : undefined}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.pressed }]}
        onPress={() => {
          setIsOpen(!isOpen)
          progress.value = withTiming(isOpen ? 0 : 1, { duration: OPEN_MS })
        }}
      >
        <Icon name='swap-horizontal-outline' size={22} color={theme.text} />
        <Text style={[styles.label, styles.rowText, { color: theme.text }]}>Switch account</Text>
        <Animated.View style={[styles.faces, facesStyle]}>
          {others.slice(0, FACES).map((account) => (
            <View key={account.userId} style={[styles.face, { borderColor: theme.surfaceRaised }]}>
              <Avatar name={account.name} size={26} />
            </View>
          ))}
          {unreadElsewhere > 0 && <View style={[styles.dot, { backgroundColor: theme.accent }]} />}
        </Animated.View>
        <Animated.View style={chevronStyle}>
          <Icon name='chevron-down' size={18} color={theme.textMuted} />
        </Animated.View>
      </Pressable>
      <Animated.View
        style={[styles.list, listStyle]}
        pointerEvents={isOpen ? 'auto' : 'none'}
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
      >
        {/* Laid out at its full height out of the flow, so it can be measured while the list is closed */}
        <View
          style={styles.measured}
          onLayout={(event) => {
            listHeight.value = event.nativeEvent.layout.height
          }}
        >
          {accounts.map((account) => (
            <AccountRowView
              key={account.userId}
              account={account}
              isLocked={Boolean(locks.get(account.userId))}
              onPress={() => {
                switchAccount(account.userId)
                onSwitched?.()
              }}
            />
          ))}
          {addRow}
        </View>
      </Animated.View>
    </View>
  )
}

export default AccountSwitcher

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 16 },
  name: { fontSize: 16, fontWeight: '600' },
  unread: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { marginLeft: -8, borderWidth: 2, borderRadius: 15 },
  dot: { width: 8, height: 8, borderRadius: 4, marginLeft: 4 },
  addIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  list: { overflow: 'hidden' },
  measured: { position: 'absolute', left: 0, right: 0, top: 0 },
})
