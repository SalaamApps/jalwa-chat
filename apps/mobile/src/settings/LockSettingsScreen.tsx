import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingRow } from '../components/SettingsView.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import { useBiometrics } from '../lock/biometrics.ts'
import { type AccountLock, LOCK_AFTER_OPTIONS, newLock } from '../lock/lockStorage.ts'
import PasscodeModal, { type PasscodeStep } from '../lock/PasscodeModal.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * The open account's lock: on with a new passcode, how long the app may be away before it locks again, and a new
 * passcode. Changing or turning it off asks for it first.
 */
const LockSettingsScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { session } = useSession()
  const { locks, setLock } = useAppLock()
  const biometrics = useBiometrics()
  const [step, setStep] = useState<PasscodeStep | null>(null)
  // Remounts the switch after a cancel, as the native one shows what was tapped until it does
  const [attempt, setAttempt] = useState(0)
  const userId = session?.userId ?? ''
  const lock = locks.get(userId) ?? null

  const save = (next: AccountLock | null) => {
    setLock(userId, next).catch((error: unknown) => {
      console.error('[LOCK] Could not save the lock', error)
      Alert.alert('That didn’t work', 'Try again.')
    })
  }

  const checkThen = (then: () => void) => {
    setStep({
      kind: 'check',
      onPassed: () => {
        setStep(null)
        then()
      },
    })
  }

  const chooseThen = (then: (passcode: string) => void) => {
    setStep({
      kind: 'choose',
      onChosen: (passcode) => {
        setStep(null)
        then(passcode)
      },
    })
  }

  const rows: SettingRow[] = [
    {
      type: 'toggle',
      key: `lock-${attempt}`,
      icon: 'lock-closed-outline',
      label: 'Lock this account',
      value: lock !== null,
      onChange: (isOn) => {
        if (isOn) {
          chooseThen((passcode) => {
            save(newLock(passcode))
          })
        } else {
          checkThen(() => {
            save(null)
          })
        }
      },
    },
    ...(lock
      ? [
          {
            type: 'picker' as const,
            key: 'lock-after',
            icon: 'timer-outline' as const,
            label: 'Lock when away',
            value: String(lock.lockAfterMs),
            options: LOCK_AFTER_OPTIONS.map((option) => ({ label: option.label, value: String(option.ms) })),
            onChange: (value: string) => {
              checkThen(() => {
                save({ ...lock, lockAfterMs: Number(value) })
              })
            },
          },
          ...(biometrics
            ? [
                {
                  type: 'toggle' as const,
                  key: `biometrics-${attempt}`,
                  icon: biometrics.icon,
                  label: `Unlock with ${biometrics.label}`,
                  value: lock.useBiometrics,
                  onChange: (useBiometrics: boolean) => {
                    checkThen(() => {
                      save({ ...lock, useBiometrics })
                    })
                  },
                },
              ]
            : []),
          {
            type: 'link' as const,
            key: 'passcode',
            icon: 'key-outline' as const,
            label: 'Change passcode',
            onPress: () => {
              checkThen(() => {
                chooseThen((passcode) => {
                  save({ ...lock, passcode, failures: 0, waitUntil: null })
                })
              })
            },
          },
        ]
      : []),
  ]

  const unlocksWith =
    biometrics && (lock?.useBiometrics ?? true) ? `${biometrics.label} or a 6-digit passcode` : 'a 6-digit passcode'
  // Anyone who knows the phone's own passcode can add their face or finger to it
  const trusts =
    biometrics && lock?.useBiometrics
      ? ` ${biometrics.label} opens it for anyone whose ${biometrics.icon === 'faceid' ? 'face' : 'fingerprint'} is set up on this phone.`
      : ''

  return (
    <View style={{ flex: 1, backgroundColor: theme.surface }}>
      <ScreenBar testID='lock-settings-back' title='App lock' onBack={router.back} />
      <SettingsView
        sections={[
          {
            key: 'lock',
            footer: lock
              ? `Unlocks with ${unlocksWith}.${trusts} Forgot the passcode? Sign out of this account and sign in again: nothing is lost, as your messages are on the server.`
              : `Locks this account behind ${unlocksWith}, so others using this phone, such as on their own account, can’t open it. Each account on the phone has its own lock.`,
            rows,
          },
        ]}
      />
      <PasscodeModal
        userId={userId}
        step={step}
        onCancel={() => {
          setStep(null)
          setAttempt(attempt + 1)
        }}
      />
    </View>
  )
}

export default LockSettingsScreen
