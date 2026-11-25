import * as SecureStore from 'expo-secure-store'

export type Session = { token: string; userId: string }

export type Account = Session

// Every account on the phone, in the order they were added, and the one open
export type StoredAccounts = { accounts: Account[]; activeUserId: string | null }

// Where someone is in signing in with a code, kept so the app reopens on the code step after they check their email
export type PendingSignIn = { email: string; sentAt: number }

const ACCOUNTS_KEY = 'jalwa.accounts'
const PENDING_SIGN_IN_KEY = 'jalwa.pendingSignIn'

// A keychain or keystore that can't be read throws; a value that can't be parsed can never be, so counts as none
const read = async <Value>(key: string): Promise<Value | null> => {
  const stored = await SecureStore.getItemAsync(key)
  if (!stored) return null
  try {
    return JSON.parse(stored) as Value
  } catch {
    return null
  }
}

const write = async (key: string, value: unknown) => {
  if (value === null) await SecureStore.deleteItemAsync(key)
  else await SecureStore.setItemAsync(key, JSON.stringify(value))
}

export const readAccounts = async (): Promise<StoredAccounts> =>
  (await read<StoredAccounts>(ACCOUNTS_KEY)) ?? { accounts: [], activeUserId: null }
export const writeAccounts = (stored: StoredAccounts) => write(ACCOUNTS_KEY, stored)

export const readPendingSignIn = () => read<PendingSignIn>(PENDING_SIGN_IN_KEY)
export const writePendingSignIn = (pending: PendingSignIn | null) => write(PENDING_SIGN_IN_KEY, pending)
