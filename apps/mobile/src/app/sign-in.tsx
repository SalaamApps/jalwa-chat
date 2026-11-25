import { useSession } from '../auth/SessionContext.tsx'
import SignIn from '../auth/SignIn.tsx'

const SignInScreen = () => {
  const { signIn } = useSession()
  return <SignIn title='Sign in to Jalwa' onSignedIn={signIn} />
}

export default SignInScreen
