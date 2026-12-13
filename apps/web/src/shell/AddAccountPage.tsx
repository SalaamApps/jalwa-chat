import { slipOfLink } from '@jalwa/shared/signInSlips'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import AuthCard from '../auth/AuthCard.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import SignInForm from '../auth/SignInForm.tsx'
import { Button } from '../components/ui/button.tsx'
import PasscodeForm from '../lock/PasscodeForm.tsx'

// A slip's details travel after the #, so they are read once and dropped from the address and history
const takeSlipFromAddress = () => {
  const slip = slipOfLink(location.href)
  if (slip) history.replaceState(history.state, '', location.pathname)
  return slip
}

type Step = 'lock-open' | 'sign-in' | 'lock-new'

/**
 * Adds another account to this computer, from the account menu, the lock screen or a sign-in slip's QR. Before the
 * next person signs in, it offers to lock the open account; after, to lock the new one, each ticked from the start.
 */
const AddAccountPage = () => {
  const { account, isLocked, signIn, setPasscode } = useSession()
  const navigate = useNavigate()
  const router = useRouter()
  const [slip] = useState(takeSlipFromAddress)
  // The open account needs a passcode before anyone else signs in here, unless it has one
  const [step, setStep] = useState<Step>(account && !account.hasPasscode && !isLocked ? 'lock-open' : 'sign-in')
  const hadAccount = Boolean(account)

  const handleCancel = () => {
    router.history.back()
  }

  const handleLockOpen = async (passcode: string | null) => {
    if (passcode) await setPasscode(passcode)
    setStep('sign-in')
  }

  const handleSignedIn = async (token: string) => {
    await signIn(token)
    if (!hadAccount) {
      await navigate({ to: '/', replace: true })
      return
    }
    setStep('lock-new')
  }

  const handleLockNew = async (passcode: string | null) => {
    if (passcode) await setPasscode(passcode)
    await navigate({ to: '/', replace: true })
  }

  if (step === 'lock-open' && account) {
    return (
      <AuthCard title='Before someone else signs in' description='This computer will have more than one account on it.'>
        <PasscodeForm
          label={`Lock ${account.summary.name} with a passcode`}
          description='Whoever uses this computer next will need it to open this account.'
          submitLabel='Continue'
          onSubmit={handleLockOpen}
        >
          <Button variant='ghost' onClick={handleCancel}>
            Cancel
          </Button>
        </PasscodeForm>
      </AuthCard>
    )
  }

  // The new account is the open one now
  if (step === 'lock-new' && account) {
    return (
      <AuthCard title='Lock this account too?' description='This computer has more than one account on it now.'>
        <PasscodeForm
          label={`Lock ${account.summary.name} with a passcode`}
          description='Jalwa locks it when you switch to another account, and after 5 minutes without use.'
          submitLabel='Done'
          onSubmit={handleLockNew}
        />
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={hadAccount ? 'Add an account' : 'Sign in to Jalwa'}
      description={slip ? undefined : 'With your email address, or a username from your school.'}
    >
      <SignInForm slip={slip} onSignedIn={handleSignedIn} />
      {hadAccount && (
        <Button variant='ghost' className='self-start' onClick={handleCancel}>
          Cancel
        </Button>
      )}
    </AuthCard>
  )
}

export default AddAccountPage
