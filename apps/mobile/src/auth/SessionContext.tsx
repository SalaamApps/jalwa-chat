import { AppState } from 'react-native'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { withSignedIn, without } from '@jalwa/client/accountList'
import { type Account, readAccounts, type Session, type StoredAccounts, writeAccounts } from './sessionStorage.ts'
import endsSession from './endsSession.ts'
import { deleteCachedMe, deleteCachedMeExcept, readCachedMe, writeCachedMe } from './meCache.ts'
import { deleteAccountDatabase, deleteAccountDatabasesExcept } from '../sync/accountDatabases.ts'
import request from '../api/request.ts'
import { clearDownloads } from '../attachments/files.ts'
import { writeAccountLock } from '../lock/lockStorage.ts'
import { forgetAccountPushState } from '../notifications/pushState.ts'

export type Me = {
  user: {
    id: string
    email: string | null
    // A managed account's address for the email of unread messages only
    digest_email?: string | null
    name: string | null
    preferred_name: string | null
    title: string | null
    // Signed in with a sign-in slip's password, which they replace first. Missing from a cached answer of an older app
    mustChangePassword?: boolean
    // When an account they asked to delete goes, unless they keep it
    deletionDueAt?: string | null
  }
  organisations: {
    id: string
    name: string
    handle: string
    role: string
    status: string
    // A managed account's, which it signs in with
    username?: string | null
  }[]
  workspaces: {
    id: string
    organisation_id: string
    name: string
    role: string
    // The name of their role, such as Manager. Missing from a backend from before roles were rows
    role_name?: string | null
    expires_at: string | null
    linked_to_user_id?: string | null
  }[]
  canCreateOrganisation: boolean
}

export type SignedInRequest = <Result = unknown>(
  path: string,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown },
) => Promise<Result>

type SessionContextValue = {
  // False until the stored accounts have been read, so the app never flashes the sign-in screen
  ready: boolean
  // The account open now
  session: Session | null
  // Every account on the phone, in the order they were added
  accounts: Account[]
  me: Me | null
  // Adds the account to the phone, or signs it in again, and opens it
  signIn: (session: Session) => Promise<void>
  switchAccount: (userId: string) => void
  // Signs out the open account, and opens the first other one on the phone, or the sign-in screen when it was the last
  signOut: () => Promise<void>
  // Asks the backend for `me` again, after something changes it such as joining a workspace
  reloadMe: () => Promise<void>
  request: SignedInRequest
}

const SessionContext = createContext<SessionContextValue | null>(null)

const NO_ACCOUNTS: StoredAccounts = { accounts: [], activeUserId: null }

/**
 * Every account on the phone with its session token, kept in secure storage, and the one open, with who it belongs to
 * and the names of their organisations and workspaces. Only the open account's database is open and syncing; the
 * others sync when switched to.
 */
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [ready, setReady] = useState(false)
  const [stored, setStored] = useState<StoredAccounts>(NO_ACCOUNTS)
  const [me, setMe] = useState<Me | null>(null)
  const active = stored.accounts.find((account) => account.userId === stored.activeUserId)
  const token = active?.token
  const userId = active?.userId
  // Kept the same object while the account stays open, as the database and requests start again when it changes
  const session = useMemo(() => (token && userId ? { token, userId } : null), [token, userId])
  // The session now in use, so an answer that arrives after a sign-out or a switch can't touch the next account
  const currentSession = useRef<Session | null>(null)
  currentSession.current = session
  const latest = useRef(stored)
  latest.current = stored
  const saving = useRef(Promise.resolve())
  // Deleting a signed-out account's data, which a sign-in waits for, so it can't delete under the same account again
  const deleting = useRef(Promise.resolve())
  // Set once the stored accounts are read: a failed read must never be saved over them as none
  const isLoaded = useRef(false)

  // Read before anything shows, as signing in over a list that couldn't be read would lose every account on it. The
  // keychain can be shut while the phone is locked, as when a push wakes the app, so a failed read tries again when the
  // app is next opened, with the splash screen up until then
  useEffect(() => {
    const load = async () => {
      if (isLoaded.current) return
      try {
        const loaded = await readAccounts()
        const userIds = loaded.accounts.map((account) => account.userId)
        const activeUserId = userIds.includes(loaded.activeUserId ?? '') ? loaded.activeUserId : (userIds[0] ?? null)
        isLoaded.current = true
        setStored({ accounts: loaded.accounts, activeUserId })
        if (activeUserId) setMe(readCachedMe(activeUserId))
        setReady(true)
        deleteAccountDatabasesExcept(userIds)
        deleteCachedMeExcept(userIds)
      } catch (error) {
        console.warn('[SESSION] Could not read the accounts on the phone, so trying again when the app opens', error)
      }
    }
    void load()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load()
    })
    return () => {
      subscription.remove()
    }
  }, [])

  // Every change is written in turn, so an older list can never land after a newer one
  useEffect(() => {
    if (!isLoaded.current) return
    saving.current = saving.current
      .then(() => writeAccounts(stored))
      .catch((error: unknown) => {
        console.error('[SESSION] Could not save the accounts on the phone', error)
      })
  }, [stored])

  const open = useCallback((next: StoredAccounts) => {
    setStored(next)
    setMe(next.activeUserId ? readCachedMe(next.activeUserId) : null)
  }, [])

  // Signs the account out on the phone and deletes its data from it, which the server still holds. Files left by an
  // app closed part way are deleted at the next launch, as the account is no longer in the list
  const forget = useCallback(
    async (forgottenUserId: string) => {
      const current = latest.current
      if (!current.accounts.some((account) => account.userId === forgottenUserId)) return

      const next = without(current, forgottenUserId)
      if (next.activeUserId === current.activeUserId) setStored(next)
      else open(next)
      // Each on its own, so one failing still deletes the rest
      const steps = [
        () => writeAccountLock(forgottenUserId, null),
        () => {
          deleteCachedMe(forgottenUserId)
          forgetAccountPushState(forgottenUserId)
          return Promise.resolve()
        },
        () => deleteAccountDatabase(forgottenUserId),
        // What they opened, so the next person on this phone can't
        () => clearDownloads(),
      ]
      deleting.current = deleting.current.then(async () => {
        for (const step of steps) {
          try {
            await step()
          } catch (error) {
            console.error('[SESSION] Could not delete the account’s data on the phone', error)
          }
        }
      })
      await deleting.current
    },
    [open],
  )

  const signedInRequest = useCallback<SignedInRequest>(
    async (path, options) => {
      try {
        return await request(path, { ...options, token: session?.token })
      } catch (error) {
        // Only while the token is still the account's: one signed in again since has a new one
        const ended = latest.current.accounts.find((account) => account.token === session?.token)
        if (endsSession(error) && ended) await forget(ended.userId)
        throw error
      }
    },
    [session, forget],
  )

  const reloadMe = useCallback(async () => {
    const asked = currentSession.current
    if (!asked) return

    try {
      const loaded = await signedInRequest<Me>('/me')
      if (asked.token !== currentSession.current?.token) return
      setMe(loaded)
      await writeCachedMe(asked.userId, loaded)
    } catch (error) {
      // A session the server ended signs out on its own; anything else, such as being offline, is worth a warning
      if (!endsSession(error)) console.warn('[SESSION] Could not load the account', error)
    }
  }, [signedInRequest])

  useEffect(() => {
    if (session) void reloadMe()
  }, [session, reloadMe])

  const signIn = useCallback(
    async (newSession: Session) => {
      await deleting.current
      const next = withSignedIn(latest.current, newSession)
      // Saved before it opens, so a sign-in is never lost to the app closing straight after
      await writeAccounts(next)
      open(next)
    },
    [open],
  )

  const switchAccount = useCallback(
    (nextUserId: string) => {
      const { accounts, activeUserId } = latest.current
      if (nextUserId !== activeUserId && accounts.some((account) => account.userId === nextUserId)) {
        open({ accounts, activeUserId: nextUserId })
      }
    },
    [open],
  )

  const signOut = useCallback(async () => {
    const signingOut = currentSession.current
    if (!signingOut) return

    try {
      await signedInRequest('/auth/sign-out', { method: 'POST' })
    } catch (error) {
      // Signed out on this phone either way. Offline, the server's session lives on until Sign out other devices ends it
      console.warn('[SESSION] Could not end the session on the server', error)
    } finally {
      await forget(signingOut.userId)
    }
  }, [signedInRequest, forget])

  const value = useMemo(
    () => ({
      ready,
      session,
      accounts: stored.accounts,
      me,
      signIn,
      switchAccount,
      signOut,
      reloadMe,
      request: signedInRequest,
    }),
    [ready, session, stored.accounts, me, signIn, switchAccount, signOut, reloadMe, signedInRequest],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export const useSession = () => {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider')
  return value
}
