import { usePathname, useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { TABS } from './tabs.ts'
import useTabBadges from './useTabBadges.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

// The tabs under the list on a wide screen, where the native tab bar is hidden so it doesn't run under the open room
const SidebarTabBar = () => {
  const theme = useTheme()
  const router = useRouter()
  const pathname = usePathname()
  const insets = useSafeAreaInsets()
  const badges = useTabBadges()

  return (
    <View
      accessibilityRole='tablist'
      style={[styles.bar, { paddingBottom: insets.bottom + 4, borderTopColor: theme.line }]}
    >
      {TABS.map((tab) => {
        // A tab stays selected on the screens under it; Rooms holds every path no other tab does
        const isActive = tab === (TABS.find(($tab) => $tab.href !== '/' && pathname.startsWith($tab.href)) ?? TABS[0])
        const color = isActive ? theme.accent : theme.textMuted
        const badge = badges[tab.key] ?? 0

        return (
          <Pressable
            key={tab.key}
            testID={`sidebar-tab-${tab.key}`}
            style={styles.tab}
            accessibilityRole='tab'
            accessibilityLabel={badge > 0 ? `${tab.label}, ${badge}` : tab.label}
            accessibilityState={{ selected: isActive }}
            onPress={() => {
              router.navigate(tab.href)
            }}
          >
            <View>
              <Icon name={isActive ? tab.activeIcon : tab.icon} size={24} color={color} />
              {badge > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                  <Text style={[styles.badgeText, { color: theme.onAccent }]}>{badge}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.label, { color }]}>{tab.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export default SidebarTabBar

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  label: { fontSize: 11, fontWeight: '500' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
})
