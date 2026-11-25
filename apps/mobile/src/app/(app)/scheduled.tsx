import { useRouter } from 'expo-router'

import ScheduledScreen from '../../scheduled/ScheduledScreen.tsx'

// The person's messages waiting to be sent, from the account sheet or a room's schedule sheet
const ScheduledRoute = () => {
  const router = useRouter()
  return (
    <ScheduledScreen
      onBack={() => {
        router.back()
      }}
    />
  )
}

export default ScheduledRoute
