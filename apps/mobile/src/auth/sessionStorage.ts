import * as SecureStore from 'expo-secure-store'

export type Session = { token: string; userId: string }

// Where someone is in signing in with a code, kept so the app reopens on the code step after they check their email
export type PendingSignIn = { email: string; sentAt: number }

const SESSION_KEY = 'jalwa.session'
const PENDING_SIGN_IN_KEY = 'jalwa.pendingSignIn'

const read = async <Value>(key: string): Promise<Value | null> => {
  const stored = await SecureStore.getItemAsync(key)
  return stored ? (JSON.parse(stored) as Value) : null
}

const write = async (key: string, value: unknown) => {
  if (value === null) await SecureStore.deleteItemAsync(key)
  else await SecureStore.setItemAsync(key, JSON.stringify(value))
}

export const readSession = () => read<Session>(SESSION_KEY)
export const writeSession = (session: Session | null) => write(SESSION_KEY, session)

export const readPendingSignIn = () => read<PendingSignIn>(PENDING_SIGN_IN_KEY)
export const writePendingSignIn = (pending: PendingSignIn | null) => write(PENDING_SIGN_IN_KEY, pending)
