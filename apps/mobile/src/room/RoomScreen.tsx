import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  roomId: string
  // Shown on a phone, where the room is its own screen; beside the list there is nothing to go back to
  onBack?: () => void
}

// shortcut: only the room's header so far, to open rooms from the list; its messages come with the next step
const RoomScreen = ({ roomId, onBack }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { workspace } = useWorkspace()
  const { room } = useRoomAndMembers({ roomId, organisationId: workspace.organisationId })

  return (
    <View style={[styles.screen, { backgroundColor: theme.chatBackground }]}>
      <View
        style={[
          styles.header,
          { paddingTop: insets.top + 4, borderBottomColor: theme.line, backgroundColor: theme.background },
        ]}
      >
        {onBack && (
          <Pressable
            testID='room-back'
            accessibilityRole='button'
            accessibilityLabel='Back'
            hitSlop={8}
            onPress={onBack}
          >
            <Icon name='chevron-back' size={28} color={theme.accent} />
          </Pressable>
        )}
        <Avatar name={room?.name ?? ''} size={36} />
        <Text testID='room-title' style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {room?.name ?? ''}
        </Text>
      </View>
    </View>
  )
}

export default RoomScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '600' },
})
