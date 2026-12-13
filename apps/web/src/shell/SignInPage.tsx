import { useNavigate, useSearch } from '@tanstack/react-router'

import AuthCard from '../auth/AuthCard.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import SignInForm from '../auth/SignInForm.tsx'

// For someone with no account on this computer yet. Once signed in, on to the page that sent them here
const SignInPage = () => {
  const { signIn } = useSession()
  const navigate = useNavigate()
  const { redirect } = useSearch({ from: '/sign-in' })

  const handleSignedIn = async (token: string) => {
    await signIn(token)
    await navigate({ to: redirect ?? '/', replace: true })
  }

  return (
    <AuthCard title='Sign in to Jalwa' description='With your email address, or a username from your school.'>
      <SignInForm onSignedIn={handleSignedIn} />
    </AuthCard>
  )
}

export default SignInPage
