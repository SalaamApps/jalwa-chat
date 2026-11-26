import usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { useStatus } from '@powersync/react'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icon, { type IconName } from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import { useNotificationPermission } from '../notifications/permission.ts'
import InviteCard from '../start/InviteCard.tsx'
import syncBannerOf from '../sync/syncBannerOf.ts'
import useTheme from '../theme/useTheme.ts'

const SYNC_TEXT = {
  offline: "You're offline. What you do now is sent once you're back.",
  syncing: 'Still getting your messages…',
}

const Banner = ({
  testID,
  icon,
  text,
  onPress,
}: {
  testID: string
  icon: IconName
  text: string
  onPress?: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      style={[styles.banner, { backgroundColor: theme.surface }]}
      onPress={onPress}
    >
      <Icon name={icon} size={18} color={theme.textMuted} />
      <Text style={[styles.text, { color: theme.text }]}>{text}</Text>
      {onPress && <Icon name='chevron-forward' size={16} color={theme.textMuted} />}
    </Pressable>
  )
}

// Above the room list: whether the phone is offline or still syncing, notifications are off, and invites waiting
const RoomBanners = () => {
  const sync = syncBannerOf(useStatus())
  const { invites } = usePendingInvites()
  const notifications = useNotificationPermission()
  const [isShowingInvites, setShowingInvites] = useState(false)
  const first = invites[0]

  if (!sync && !first && !notifications.isOff) return null

  return (
    <View style={styles.banners}>
      {sync && <Banner testID={`rooms-banner-${sync}`} icon='time-outline' text={SYNC_TEXT[sync]} />}
      {notifications.isOff && (
        // Admins see a person with notifications off in member health, as they may miss what's sent
        <Banner
          testID='rooms-banner-notifications'
          icon='notifications-off-outline'
          text='Notifications are off, so you won’t hear about new messages. Turn them on'
          onPress={() => void notifications.turnOn()}
        />
      )}
      {first && (
        <Banner
          testID='rooms-banner-invites'
          icon='mail-outline'
          text={
            invites.length === 1
              ? `You're invited to ${first.workspace_name} at ${first.organisation_name}`
              : `${invites.length} invites are waiting for you`
          }
          onPress={() => {
            setShowingInvites(true)
          }}
        />
      )}
      <Sheet
        visible={isShowingInvites && invites.length > 0}
        onClose={() => {
          setShowingInvites(false)
        }}
      >
        {invites.map((invite) => (
          <InviteCard key={invite.id} invite={invite} now={new Date()} />
        ))}
      </Sheet>
    </View>
  )
}

export default RoomBanners

const styles = StyleSheet.create({
  banners: { gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 12 },
  text: { flex: 1, fontSize: 14 },
})
