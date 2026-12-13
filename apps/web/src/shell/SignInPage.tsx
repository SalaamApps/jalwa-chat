import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import SignInScreen from '../screens/SignInScreen.tsx'

// Once signed in, the route's check sends them on to the page that sent them here
const SignInPage = () => {
  const { token } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (token) void router.invalidate()
  }, [token, router])

  return <SignInScreen />
}

export default SignInPage
