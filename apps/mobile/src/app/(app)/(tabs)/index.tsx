import useRoomList from '@jalwa/hooks/useRoomList'
import { ScrollView, StyleSheet, Text } from 'react-native'

import { useSession } from '../../../auth/SessionContext.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'
import useTheme from '../../../theme/useTheme.ts'
import { useWorkspace } from '../../../workspace/WorkspaceContext.tsx'

// The workspace's rooms, by name, until the room list is built
const RoomNames = ({ search }: { search: string }) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const rooms = useRoomList({ userId: session?.userId ?? '', workspaceId: workspace.id })
  const shown = rooms.data.filter((room) => room.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {shown.map((room) => (
        <Text key={room.room_id} style={[styles.room, { color: theme.text }]}>
          {room.name}
        </Text>
      ))}
    </ScrollView>
  )
}

const RoomsTab = () => <TabScreen searchLabel='Search rooms'>{(search) => <RoomNames search={search} />}</TabScreen>

export default RoomsTab

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  room: { fontSize: 17 },
})
