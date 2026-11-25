import { useCallback, useEffect, useState } from 'react'

import { useAppLock } from './AppLockContext.tsx'
import { authenticate, useBiometrics } from './biometrics.ts'
import waitText from '../api/waitText.ts'

/**
 * Asks for the account's lock: Face ID or a fingerprint, when the phone has one, or its passcode. After five wrong
 * passcodes each try waits longer, and the keypad stays off until it can be used.
 */
const usePasscodeCheck = (userId: string, prompt: string, onPassed: () => void) => {
  const { checkPasscode, locks } = useAppLock()
  const phoneBiometrics = useBiometrics()
  const biometrics = locks.get(userId)?.useBiometrics === false ? null : phoneBiometrics
  const [message, setMessage] = useState<string | null>(null)
  const [waitUntil, setWaitUntil] = useState<number | null>(null)

  useEffect(() => {
    if (waitUntil === null) return
    const timeout = setTimeout(
      () => {
        setWaitUntil(null)
        setMessage(null)
      },
      Math.max(waitUntil - Date.now(), 0),
    )
    return () => {
      clearTimeout(timeout)
    }
  }, [waitUntil])

  const tryBiometrics = useCallback(async () => {
    if (!biometrics) return
    try {
      if (await authenticate(prompt)) onPassed()
    } catch (error) {
      console.warn('[LOCK] Could not ask for Face ID or a fingerprint', error)
    }
  }, [biometrics, prompt, onPassed])

  const submit = useCallback(
    async (passcode: string) => {
      try {
        const result = await checkPasscode(userId, passcode)
        if (result.ok) {
          onPassed()
          return
        }
        setWaitUntil(result.waitUntil)
        setMessage(
          result.waitUntil
            ? `Wrong passcode. Try again in ${waitText(Math.ceil((result.waitUntil - Date.now()) / 1000))}.`
            : 'Wrong passcode. Try again.',
        )
      } catch (error) {
        console.error('[LOCK] Could not check the passcode', error)
        setMessage('Couldn’t check the passcode. Try again.')
      }
    },
    [checkPasscode, userId, onPassed],
  )

  return { biometrics, tryBiometrics, submit, message, isWaiting: waitUntil !== null }
}

export default usePasscodeCheck
