import { useRef, useState } from 'react'
import { Alert } from 'react-native'

import accountSummaryOf from '@jalwa/client/accountSummaryOf'
import { useSession } from './SessionContext.tsx'
import type { Session } from './sessionStorage.ts'
import SignIn from './SignIn.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import { newLock } from '../lock/lockStorage.ts'
import PasscodeModal, { type PasscodeStep } from '../lock/PasscodeModal.tsx'

/**
 * Another account on this phone, such as a child's, signed in with its email code or slip, which then opens. On
 * adding the second, offers to lock the one already here, so whoever uses the new one can't open it.
 */
const AddAccount = ({ onCancel }: { onCancel: () => void }) => {
  const { session, accounts, me, signIn } = useSession()
  const { locks, setLock } = useAppLock()
  const [step, setStep] = useState<PasscodeStep | null>(null)
  const offered = useRef<() => void>(undefined)
  const name = accountSummaryOf(me).name

  // Settles once the person has locked their account or chosen not to
  const offerLock = (userId: string) =>
    new Promise<void>((resolve) => {
      offered.current = resolve
      Alert.alert(
        `Lock ${name}’s account?`,
        'So whoever uses the new account on this phone can’t open yours. You unlock it with Face ID, a fingerprint or a passcode.',
        [
          { text: 'Not now', style: 'cancel', onPress: resolve },
          {
            text: 'Lock it',
            onPress: () => {
              setStep({
                kind: 'choose',
                onChosen: (passcode) => {
                  setLock(userId, newLock(passcode))
                    .catch((error: unknown) => {
                      console.error('[LOCK] Could not lock the account', error)
                    })
                    .finally(() => {
                      setStep(null)
                      resolve()
                    })
                },
              })
            },
          },
        ],
      )
    })

  const handleSignedIn = async (added: Session) => {
    if (session && accounts.length === 1 && added.userId !== session.userId && !locks.get(session.userId)) {
      await offerLock(session.userId)
    }
    await signIn(added)
  }

  return (
    <>
      <SignIn title='Add an account' onSignedIn={handleSignedIn} onCancel={onCancel} />
      {session && (
        <PasscodeModal
          userId={session.userId}
          step={step}
          onCancel={() => {
            setStep(null)
            offered.current?.()
          }}
        />
      )}
    </>
  )
}

export default AddAccount
