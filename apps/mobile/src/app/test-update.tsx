import { useLocalSearchParams, useRouter } from 'expo-router'

import TestUpdateScreen from '../updates/TestUpdateScreen.tsx'

// Opened by a test update link, signed in or not; `+native-intent.tsx` turns the link into this route
const TestUpdateRoute = () => {
  const router = useRouter()
  const { channel } = useLocalSearchParams<{ channel: string }>()

  return (
    <TestUpdateScreen
      channel={channel}
      onClose={() => {
        if (router.canGoBack()) router.back()
        else router.replace('/')
      }}
    />
  )
}

export default TestUpdateRoute
