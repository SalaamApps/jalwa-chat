import { useLocalSearchParams, useRouter } from 'expo-router'

import RoomScreen from '../../../room/RoomScreen.tsx'

// A room as its own screen, on a phone; on a wide screen it opens beside the list instead (SplitView)
const RoomRoute = () => {
  const router = useRouter()
  const { roomId } = useLocalSearchParams<{ roomId: string }>()

  return (
    <RoomScreen
      // A new room starts afresh, from its own read cursor
      key={roomId}
      roomId={roomId}
      onBack={() => {
        router.back()
      }}
    />
  )
}

export default RoomRoute
