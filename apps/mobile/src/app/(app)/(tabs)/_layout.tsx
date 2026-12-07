import { NativeTabs } from 'expo-router/native-tabs'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { NATIVE_ICONS } from '../../../components/Icon.tsx'
import { PushOpener } from '../../../notifications/NotificationsProvider.tsx'
import { useAskForNotificationsOnce } from '../../../notifications/permission.ts'
import ShareOpener from '../../../share/ShareOpener.tsx'
import { TABS } from '../../../shell/tabs.ts'
import useIsWide from '../../../shell/useIsWide.ts'
import useTabBadges from '../../../shell/useTabBadges.ts'
import useTheme from '../../../theme/useTheme.ts'
import UrgentUpdateSheet from '../../../updates/UrgentUpdateSheet.tsx'

// The platform's own tab bar: Liquid Glass on iOS 26, the Material 3 navigation bar on Android
const TabsLayout = () => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const isWide = useIsWide()
  const badges = useTabBadges()
  // Once signed in and past the first steps, so no one has to find the banner to turn them on
  useAskForNotificationsOnce()

  return (
    <>
      <NativeTabs
        tintColor={theme.accent}
        // On a wide screen the tabs sit under the list instead, so they don't run under the open room (SplitView)
        hidden={isWide}
        // Material 3 labels every tab; Android's own default shows only the selected one's
        labelVisibilityMode='labeled'
      >
        {TABS.map((tab) => {
          const badge = badges[tab.key] ?? 0
          return (
            <NativeTabs.Trigger
              key={tab.key}
              name={tab.key}
              contentStyle={{ paddingTop: insets.top, backgroundColor: theme.background }}
            >
              <NativeTabs.Trigger.Icon
                sf={{ default: NATIVE_ICONS[tab.icon].sf, selected: NATIVE_ICONS[tab.activeIcon].sf }}
                md={NATIVE_ICONS[tab.icon].md}
              />
              <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
              {badge > 0 && <NativeTabs.Trigger.Badge>{String(badge)}</NativeTabs.Trigger.Badge>}
            </NativeTabs.Trigger>
          )
        })}
      </NativeTabs>
      {/* Here, once the navigator is ready, to open a tapped push's room */}
      <PushOpener />
      {/* And to take what another app shared */}
      <ShareOpener />
      <UrgentUpdateSheet />
    </>
  )
}

export default TabsLayout
