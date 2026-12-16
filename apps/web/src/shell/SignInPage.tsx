import { useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import AuthCard from '../auth/AuthCard.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import SignInForm from '../auth/SignInForm.tsx'
import { canKeepFiles } from '../powersync/databaseFiles.ts'

// For someone with no account on this computer yet. Once signed in, on to the page that sent them here
const SignInPage = () => {
  const { signIn } = useSession()
  const navigate = useNavigate()
  const { redirect } = useSearch({ from: '/sign-in' })
  // Asked before a code is sent, as a private window could sign in but never open the messages
  const [isPrivateWindow, setPrivateWindow] = useState(false)
  useEffect(() => {
    void canKeepFiles().then((canKeep) => {
      setPrivateWindow(!canKeep)
    })
  }, [])

  const handleSignedIn = async (token: string) => {
    await signIn(token)
    await navigate({ to: redirect ?? '/', replace: true })
  }

  if (isPrivateWindow) {
    return (
      <AuthCard
        title='Open Jalwa in a normal window'
        description='This window can’t keep Jalwa’s messages on the computer, as happens in a private window or a browser set to keep nothing.'
      />
    )
  }

  return (
    <AuthCard title='Sign in to Jalwa' description='With your email address, or a username from your school.'>
      <SignInForm onSignedIn={handleSignedIn} />
    </AuthCard>
  )
}

export default SignInPage
