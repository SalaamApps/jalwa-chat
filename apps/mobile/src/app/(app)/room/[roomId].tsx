import { useLocalSearchParams, useRouter } from 'expo-router'

import RoomScreen from '../../../room/RoomScreen.tsx'
import { useOpenSearch } from '../../../shell/SplitView.tsx'

// A room as its own screen, on a phone; on a wide screen it opens beside the list instead (SplitView)
const RoomRoute = () => {
  const router = useRouter()
  const openSearch = useOpenSearch()
  const { roomId, messageId, threadRootId, threadUserId } = useLocalSearchParams<{
    roomId: string
    messageId?: string
    threadRootId?: string
    threadUserId?: string
  }>()

  return (
    <RoomScreen
      // A new room starts afresh, from its own read cursor
      key={roomId}
      roomId={roomId}
      place={messageId ? { messageId, threadRootId, threadUserId } : undefined}
      onBack={() => {
        router.back()
      }}
      onSearch={openSearch}
    />
  )
}

export default RoomRoute
