import { ROOM_SORT_CHOICES, SAVED_SORT_CHOICES, sortChoiceOf, TASK_SORT_CHOICES } from '@jalwa/client/listSortChoices'
import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import useLabels from '@jalwa/hooks/useLabels'
import usePreferenceChange from '@jalwa/hooks/usePreferenceChange'
import usePreferences from '@jalwa/hooks/usePreferences'
import useUserProfile from '@jalwa/hooks/useUserProfile'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import Constants from 'expo-constants'
import * as Updates from 'expo-updates'
import { useRouter } from 'expo-router'
import { Alert, Linking, StyleSheet, Text, View } from 'react-native'

import { API_URL } from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingSection } from '../components/SettingsView.tsx'
import AccountSwitcher from '../shell/AccountSwitcher.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import { useNotificationPermission } from '../notifications/permission.ts'
import useSignOut from '../sync/useSignOut.ts'
import useTheme from '../theme/useTheme.ts'
import aboutThisVersion from '../updates/aboutThisVersion.ts'
import { testChannelOf } from '../updates/updateChannel.ts'
import { useAppUpdate } from '../updates/AppUpdateContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// Hours from 00:00 to 23:00, for quiet hours, as the backend takes them
const HOURS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`)
// The hours, with a time set elsewhere, such as 22:30 on the web, so it still shows
const hoursWith = (time: string | null) => (time && !HOURS.includes(time) ? [...HOURS, time].sort() : HOURS)
// shortcut: no privacy policy page exists yet, so its row shows only once one is set in the app's environment
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL

/**
 * Settings, from your avatar's sheet: you, how you're told about messages, your messages and the people you hid,
 * the phone's storage, and your account. Drawn in the platform's own controls (SettingsView). What syncs is a
 * preference on the person; storage is this phone's.
 */
const SettingsScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const { profile } = useUserProfile(userId)
  const { preferences, groupingGroupIds, roomSort, savedSort, taskSort } = usePreferences()
  const { groups } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { rejections } = useWriteRejections()
  const change = usePreferenceChange(userId)
  const signOut = useSignOut()
  const { locks } = useAppLock()
  const notifications = useNotificationPermission()
  let notificationsDetail: string | undefined
  if (notifications.isAllowed !== null) notificationsDetail = notifications.isAllowed ? 'On' : 'Off'
  const { isManaged, isLoading: isLoadingManaged } = useIsManagedAccount(userId)
  // A managed account's organisation looks after it, so it has no email to change and can't delete itself
  const isOwnAccount = !isManaged && !isLoadingManaged
  const name = profile?.preferred_name ?? profile?.name ?? ''
  const roomGroups = groups.filter((group) => group.applies_to === LabelAppliesTo.rooms && !group.archived_at)
  const quietStart = preferences?.quiet_hours_start ?? null
  const quietEnd = preferences?.quiet_hours_end ?? null
  const appUpdate = useAppUpdate()
  const testChannel = testChannelOf()

  const page = (path: string) => () => {
    router.push(`/settings/${path}`)
  }

  const confirmed = (title: string, message: string, verb: string, run: () => Promise<void>) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: verb,
        style: 'destructive',
        onPress: () => {
          run().catch((error: unknown) => {
            Alert.alert('That didn’t work', error instanceof Error ? error.message : 'Try again.')
          })
        },
      },
    ])
  }

  const sections: SettingSection[] = [
    {
      key: 'you',
      title: 'You',
      rows: [
        {
          type: 'link',
          key: 'profile',
          icon: 'person-outline',
          label: 'Profile and email',
          detail: profile?.email ?? undefined,
          onPress: page('profile'),
        },
      ],
    },
    {
      key: 'notifications',
      title: 'Notifications',
      footer: 'Quiet hours hold back pushes, except reminders. These sync to your other devices.',
      rows: [
        {
          type: 'link',
          key: 'phone-notifications',
          icon: 'phone-portrait-outline',
          label: 'Notifications on this phone',
          detail: notificationsDetail,
          // Once allowed, the phone's settings, where they can be turned off; until then, the phone's own question or
          // its settings once that has been answered no
          onPress: () => void (notifications.isAllowed ? Linking.openSettings() : notifications.turnOn()),
        },
        {
          type: 'picker',
          key: 'level',
          icon: 'notifications-outline',
          label: 'Notify me about',
          value: preferences?.default_notification_level ?? NotificationLevel.all,
          options: [
            { label: 'Every message', value: NotificationLevel.all },
            { label: 'Mentions only', value: NotificationLevel.mentions },
            { label: 'Nothing', value: NotificationLevel.none },
          ],
          onChange: (value) => {
            change({
              defaultNotificationLevel:
                Object.values(NotificationLevel).find((level: string) => level === value) ?? NotificationLevel.all,
            })
          },
        },
        {
          type: 'picker',
          key: 'quiet-start',
          icon: 'moon-outline',
          label: 'Quiet from',
          value: quietStart ?? 'off',
          options: [
            { label: 'Off', value: 'off' },
            ...hoursWith(quietStart).map((hour) => ({ label: hour, value: hour })),
          ],
          onChange: (value) => {
            // Quiet hours take a start and an end together
            if (value === 'off') change({ quietHoursStart: null, quietHoursEnd: null })
            else change({ quietHoursStart: value, quietHoursEnd: quietEnd ?? '07:00' })
          },
        },
        ...(quietStart
          ? [
              {
                type: 'picker' as const,
                key: 'quiet-end',
                icon: 'alarm-outline' as const,
                label: 'Until',
                value: quietEnd ?? '07:00',
                options: hoursWith(quietEnd).map((hour) => ({ label: hour, value: hour })),
                onChange: (value: string) => {
                  change({ quietHoursEnd: value })
                },
              },
            ]
          : []),
        {
          type: 'picker',
          key: 'digest',
          icon: 'mail-outline',
          label: 'Email of unread messages',
          value: preferences?.digest ?? DigestFrequency.off,
          options: [
            { label: 'Off', value: DigestFrequency.off },
            { label: 'Daily', value: DigestFrequency.daily },
          ],
          onChange: (value) => {
            change({
              digest:
                Object.values(DigestFrequency).find((frequency: string) => frequency === value) ?? DigestFrequency.off,
            })
          },
        },
        { type: 'link', key: 'muted', icon: 'notifications-off-outline', label: 'Muted rooms', onPress: page('muted') },
      ],
    },
    {
      key: 'messages',
      title: 'Messages',
      rows: [
        {
          type: 'link',
          key: 'scheduled',
          icon: 'time-outline',
          label: 'Scheduled messages',
          onPress: () => {
            router.push('/scheduled')
          },
        },
        { type: 'link', key: 'reactions', icon: 'happy-outline', label: 'Quick reactions', onPress: page('reactions') },
        ...(roomGroups.length > 0
          ? [
              {
                type: 'picker' as const,
                key: 'grouping',
                icon: 'options-outline' as const,
                label: 'Group rooms by',
                // One archived since it was chosen falls back to the default
                value: roomGroups.some((group) => group.id === groupingGroupIds[0])
                  ? (groupingGroupIds[0] ?? 'default')
                  : 'default',
                options: [
                  { label: 'The workspace’s default', value: 'default' },
                  ...roomGroups.map((group) => ({ label: group.name, value: group.id })),
                ],
                onChange: (value: string) => {
                  change({ groupingGroupIds: value === 'default' ? [] : [value] })
                },
              },
            ]
          : []),
        {
          type: 'picker',
          key: 'room-sort',
          icon: 'swap-vertical-outline',
          label: 'Sort rooms',
          value: roomSort,
          options: [...ROOM_SORT_CHOICES],
          onChange: (value: string) => {
            const roomSort = sortChoiceOf(ROOM_SORT_CHOICES, value)
            if (roomSort) change({ roomSort })
          },
        },
        {
          type: 'picker',
          key: 'saved-sort',
          icon: 'swap-vertical-outline',
          label: 'Sort saved messages',
          value: savedSort,
          options: [...SAVED_SORT_CHOICES],
          onChange: (value: string) => {
            const savedSort = sortChoiceOf(SAVED_SORT_CHOICES, value)
            if (savedSort) change({ savedSort })
          },
        },
        {
          type: 'picker',
          key: 'task-sort',
          icon: 'swap-vertical-outline',
          label: 'Sort tasks',
          value: taskSort,
          options: [...TASK_SORT_CHOICES],
          onChange: (value: string) => {
            const taskSort = sortChoiceOf(TASK_SORT_CHOICES, value)
            if (taskSort) change({ taskSort })
          },
        },
        { type: 'link', key: 'hidden', icon: 'eye-off-outline', label: 'Hidden people', onPress: page('hidden') },
        ...(rejections.length > 0
          ? [
              {
                type: 'link' as const,
                key: 'not-sent',
                icon: 'information-circle-outline' as const,
                label: 'Changes not saved',
                detail: rejections.length === 1 ? '1 refused' : `${rejections.length} refused`,
                onPress: page('not-sent'),
              },
            ]
          : []),
      ],
    },
    {
      key: 'phone',
      title: 'This phone',
      rows: [
        {
          type: 'link',
          key: 'lock',
          icon: 'lock-closed-outline',
          label: 'App lock',
          detail: locks.get(userId) ? 'On' : 'Off',
          onPress: page('lock'),
        },
        { type: 'link', key: 'storage', icon: 'phone-portrait-outline', label: 'Storage', onPress: page('storage') },
      ],
    },
    {
      key: 'about',
      title: 'About',
      rows: [
        ...(appUpdate.isEnabled ? [updateRow(appUpdate)] : []),
        ...(testChannel
          ? [
              {
                type: 'link' as const,
                key: 'test-channel',
                icon: 'flask-outline' as const,
                label: 'Back to the normal version',
                detail: `Testing ${testChannel}`,
                onPress: () => {
                  router.push(`/test-update?channel=${testChannel}`)
                },
              },
            ]
          : []),
        { type: 'link', key: 'server', icon: 'link-outline', label: 'Server', detail: API_URL },
        ...(PRIVACY_URL
          ? [
              {
                type: 'link' as const,
                key: 'privacy',
                icon: 'lock-closed-outline' as const,
                label: 'Privacy policy',
                onPress: () => void Linking.openURL(PRIVACY_URL),
              },
            ]
          : []),
      ],
    },
    {
      key: 'account',
      title: 'Account',
      footer: aboutThisVersion({
        version: Constants.expoConfig?.version,
        isEnabled: Updates.isEnabled,
        isEmbeddedLaunch: Updates.isEmbeddedLaunch,
        updateId: Updates.updateId,
        testChannel,
      }),
      rows: [
        {
          type: 'link',
          key: 'sign-out',
          icon: 'log-out-outline',
          label: 'Sign out',
          onPress: () => {
            signOut().catch((error: unknown) => {
              console.error('[SETTINGS] Could not sign out', error)
            })
          },
        },
        {
          type: 'link',
          key: 'sign-out-others',
          icon: 'exit-outline',
          label: 'Sign out on other devices',
          onPress: () => {
            confirmed('Sign out everywhere else?', 'This phone stays signed in.', 'Sign out', async () => {
              await request('/auth/sign-out-others', { method: 'POST' })
              Alert.alert('Signed out everywhere else')
            })
          },
        },
        ...(isOwnAccount
          ? [
              {
                type: 'link' as const,
                key: 'delete',
                icon: 'trash-outline' as const,
                label: 'Delete your account',
                destructive: true,
                onPress: page('delete-account'),
              },
            ]
          : []),
      ],
    },
  ]

  return (
    <View style={[styles.screen, { backgroundColor: theme.surface }]}>
      <ScreenBar testID='settings-back' title='Settings' onBack={router.back} />
      <SettingsView
        sections={sections}
        header={
          <View style={styles.header}>
            <Avatar name={name} size={72} />
            <Text testID='settings-name' style={[styles.name, { color: theme.text }]}>
              {name}
            </Text>
            {profile?.email && <Text style={{ color: theme.textMuted }}>{profile.email}</Text>}
            <View style={styles.switcher}>
              <AccountSwitcher
                onAdd={() => {
                  router.push('/add-account')
                }}
              />
            </View>
          </View>
        }
      />
    </View>
  )
}

export default SettingsScreen

// Restarts onto a downloaded update, or asks for one
const updateRow = ({ status, isChecking, checkResult, check, restart }: ReturnType<typeof useAppUpdate>) => {
  if (status !== 'none') {
    return {
      type: 'link' as const,
      key: 'update',
      icon: 'arrow-up-circle-outline' as const,
      label: 'Restart to update',
      detail: 'Ready',
      onPress: () => void restart(),
    }
  }

  let detail: string | undefined
  if (isChecking) detail = 'Checking…'
  else if (checkResult === 'up-to-date') detail = 'Up to date'
  else if (checkResult === 'failed') detail = 'Couldn’t check'

  return {
    type: 'link' as const,
    key: 'update',
    icon: 'arrow-up-circle-outline' as const,
    label: 'Check for updates',
    detail,
    onPress: isChecking ? undefined : () => void check(),
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { alignItems: 'center', gap: 4, paddingVertical: 12 },
  name: { fontSize: 22, fontWeight: '700' },
  switcher: { alignSelf: 'stretch', marginTop: 8 },
})
