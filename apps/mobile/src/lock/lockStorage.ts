import * as SecureStore from 'expo-secure-store'

export const PASSCODE_LENGTH = 6

export type AccountLock = {
  // Kept as typed: it sits in the keychain or keystore, and with a million possible codes a hash would add nothing
  passcode: string
  // How long the app may be away before the account locks again
  lockAfterMs: number
  // Face ID or a fingerprint opens it too. They trust every face or finger set up on the phone, which anyone who knows
  // the phone's passcode can add, so this can be turned off
  useBiometrics: boolean
  // Wrong passcodes in a row, and until when the next must wait
  failures: number
  waitUntil: number | null
}

export const LOCK_AFTER_OPTIONS = [
  { label: 'Immediately', ms: 0 },
  { label: 'After 1 minute', ms: 60_000 },
  { label: 'After 15 minutes', ms: 15 * 60_000 },
]

export const DEFAULT_LOCK_AFTER_MS = 60_000

// A lock just turned on, with Face ID or a fingerprint too, as most people expect
export const newLock = (passcode: string): AccountLock => ({
  passcode,
  lockAfterMs: DEFAULT_LOCK_AFTER_MS,
  useBiometrics: true,
  failures: 0,
  waitUntil: null,
})

const keyNameOf = (userId: string) => `jalwa.lock.${userId}`

export const readAccountLock = async (userId: string): Promise<AccountLock | null> => {
  const stored = await SecureStore.getItemAsync(keyNameOf(userId))
  return stored ? (JSON.parse(stored) as AccountLock) : null
}

export const writeAccountLock = async (userId: string, lock: AccountLock | null) => {
  if (lock) await SecureStore.setItemAsync(keyNameOf(userId), JSON.stringify(lock))
  else await SecureStore.deleteItemAsync(keyNameOf(userId))
}
