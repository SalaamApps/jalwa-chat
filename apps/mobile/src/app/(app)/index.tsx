import useRoomList from '@jalwa/hooks/useRoomList'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '../../auth/SessionContext.tsx'
import Button from '../../components/Button.tsx'
import useSignOut from '../../sync/useSignOut.ts'
import useTheme from '../../theme/useTheme.ts'

// Where a signed-in person lands until the room list is built: their name and their first workspace's rooms
const HomeScreen = () => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { session, me } = useSession()
  const signOut = useSignOut()
  const name = me?.user.preferred_name ?? me?.user.name ?? me?.user.email
  const rooms = useRoomList({ userId: session?.userId ?? '', workspaceId: me?.workspaces[0]?.id ?? '' })

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 24 }]}
    >
      <Text testID='home-signed-in-as' style={[styles.title, { color: theme.text }]}>
        {name ? `Signed in as ${name}` : 'Signed in'}
      </Text>
      {rooms.data.map((room) => (
        <Text key={room.room_id} style={[styles.room, { color: theme.text }]}>
          {room.name}
        </Text>
      ))}
      <Button testID='home-sign-out' label='Sign out' variant='plain' onPress={() => void signOut()} />
    </ScrollView>
  )
}

export default HomeScreen

const styles = StyleSheet.create({
  content: { padding: 24, gap: 12 },
  title: { fontSize: 22, fontWeight: '600' },
  room: { fontSize: 17 },
})
