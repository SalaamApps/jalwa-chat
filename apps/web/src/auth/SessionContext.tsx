import { type AccountList, withSignedIn, without } from '@jalwa/client/accountList'
import accountSummaryOf from '@jalwa/client/accountSummaryOf'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import request, { type RefusedWith, SESSION_ENDED_EVENT, SESSION_LOCKED_EVENT } from '../api/request.ts'
import { deleteDatabaseFiles, deleteDatabasesExcept } from '../powersync/databaseFiles.ts'
import {
  ACCOUNTS_KEY,
  activeAccountOf,
  isAccountListUnreadable,
  readAccounts,
  readUnlockProof,
  type WebAccount,
  writeAccounts,
  writeUnlockProof,
} from './accountStorage.ts'
import { askTabsForProof, listenToTabs, tellTabs } from './tabChannel.ts'

export type Me = {
  user: {
    id: string
    email: string | null
    // A managed account's address for the email of unread messages only
    digest_email?: string | null
    name: string | null
    preferred_name: string | null
    title: string | null
    // Signed in with a sign-in slip's password, which they replace first
    mustChangePassword: boolean
    // When an account they asked to delete goes, unless they keep it
    deletionDueAt: string | null
  }
  organisations: {
    id: string
    name: string
    handle: string
    role: string
    status: string
    username: string | null
  }[]
  workspaces: {
    id: string
    organisation_id: string
    name: string
    role: string
    // The name of their role, such as Manager. Missing from a backend from before roles were rows
    role_name?: string | null
    expires_at: string | null
    linked_to_user_id: string | null
  }[]
  canCreateOrganisation: boolean
  session: { hasPasscode: boolean }
}

type SessionContextValue = {
  // Every account signed in on this browser, and the one open
  accounts: WebAccount[]
  account: WebAccount | null
  token: string | null
  me: Me | null
  // Null while finding out, as another tab may share the unlock. Back to null whenever another account opens, so
  // nothing runs on the last one's answer
  isLocked: boolean | null
  signIn: (token: string) => Promise<void>
  switchAccount: (userId: string) => Promise<void>
  signOut: () => Promise<void>
  lock: () => Promise<void>
  unlock: (passcode: string) => Promise<void>
  setPasscode: (passcode: string | null) => Promise<void>
  reloadMe: () => Promise<void>
  setClearLocalData: (clear: (() => Promise<void>) | null) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

const refusedWithOf = (event: Event) => (event as CustomEvent<RefusedWith>).detail

// Where the test client kept its one token, which no passcode can protect
const OLD_TOKEN_KEY = 'jalwa.session'

/**
 * The accounts on this browser and the one open: who it is, with the names of their organisations and workspaces,
 * which never sync, and whether it is locked. A session with a passcode is locked until this tab or another proves
 * an unlock; switching to another account, Lock now and a few idle minutes lock it again. Every change reaches the
 * other tabs, through storage for the accounts and a BroadcastChannel for unlocking.
 */
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [list, setList] = useState(readAccounts)
  const account = activeAccountOf(list)
  const userId = account?.userId ?? null
  const hasPasscode = account?.hasPasscode ?? false
  const [me, setMe] = useState<Me | null>(null)
  const [isLocked, setIsLocked] = useState<boolean | null>(null)

  // Reads the list afresh for each change, as another tab may have changed it, and writes it for the others
  const updateList = useCallback((change: (current: AccountList<WebAccount>) => AccountList<WebAccount>) => {
    const next = change(readAccounts())
    writeAccounts(next)
    setList(next)
  }, [])

  // Empties the open account's database before it goes, as classroom computers are shared. AppGate sets it while the
  // database is open
  const clearLocalDataRef = useRef<(() => Promise<void>) | null>(null)
  const setClearLocalData = useCallback((clear: (() => Promise<void>) | null) => {
    clearLocalDataRef.current = clear
  }, [])

  // Takes an account off this browser: its data, its unlock and its place in the list. The next account opens
  const forgetAccount = useCallback(
    async (forgotten: WebAccount) => {
      const isOpen = activeAccountOf(readAccounts())?.userId === forgotten.userId
      const clearLocalData = isOpen ? clearLocalDataRef.current : null
      try {
        await clearLocalData?.()
      } catch (error) {
        console.error('[SESSION] Could not empty the local database', error)
      }

      writeUnlockProof(forgotten.userId, null)
      updateList((current) => without(current, forgotten.userId))
      if (isOpen) {
        setMe(null)
        setIsLocked(null)
      }
      // An open database is deleted once AppGate closes it
      if (!clearLocalData) await deleteDatabaseFiles(forgotten.databaseId)
    },
    [updateList],
  )

  // Locked until proved otherwise: by this tab's proof, which a request may yet find has ended, or another tab's
  useEffect(() => {
    if (!userId) return
    if (!hasPasscode || readUnlockProof(userId)) {
      setIsLocked(false)
      return
    }

    let isCurrent = true
    setIsLocked(null)
    void askTabsForProof(userId).then((unlockProof) => {
      if (!isCurrent) return
      if (unlockProof) writeUnlockProof(userId, unlockProof)
      // The passcode may have been typed while waiting
      setIsLocked(!readUnlockProof(userId))
    })
    return () => {
      isCurrent = false
    }
  }, [userId, hasPasscode])

  const reloadMe = useCallback(async () => {
    const loaded = await request<Me>('/me')
    setMe(loaded)
    const summary = accountSummaryOf(loaded)
    updateList((current) => ({
      ...current,
      accounts: current.accounts.map(($account) =>
        $account.userId === loaded.user.id
          ? { ...$account, summary, hasPasscode: loaded.session.hasPasscode }
          : $account,
      ),
    }))
  }, [updateList])

  useEffect(() => {
    if (userId && isLocked === false) {
      reloadMe().catch((error: unknown) => {
        console.error('[SESSION] Could not read who is signed in', error)
      })
    }
  }, [userId, isLocked, reloadMe])

  // At start, the databases of accounts no longer here: signed out in a tab that couldn't delete them, or signed in
  // again. Not when the list can't be read, as that would delete changes still waiting to be sent
  useEffect(() => {
    if (isAccountListUnreadable()) return
    deleteDatabasesExcept(readAccounts().accounts.map(($account) => $account.databaseId)).catch((error: unknown) => {
      // A window that keeps no files, which the page says once it needs one
      console.warn('[DATABASE] Could not sweep old databases', error)
    })
  }, [])

  // The test client's token, ended and taken away, as the next person at the computer could read it
  useEffect(() => {
    const oldToken = localStorage.getItem(OLD_TOKEN_KEY)
    if (!oldToken) return
    localStorage.removeItem(OLD_TOKEN_KEY)
    request('/auth/sign-out', { method: 'POST', token: oldToken }).catch((error: unknown) => {
      console.error('[SESSION] The backend did not end the old session', error)
    })
  }, [])

  // Another tab signed in, out or switched accounts
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== ACCOUNTS_KEY) return
      const next = readAccounts()
      setList((current) => {
        if (current.activeUserId !== next.activeUserId) {
          setMe(null)
          setIsLocked(null)
        }
        return next
      })
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  // The backend refused the open account's session: its unlock ended, or the session did. Not a request sent before
  // the account changed, or before it was unlocked again
  useEffect(() => {
    const handleLocked = (event: Event) => {
      const open = activeAccountOf(readAccounts())
      const { token, unlockProof } = refusedWithOf(event)
      if (open?.token !== token || unlockProof !== readUnlockProof(open.userId)) return
      writeUnlockProof(open.userId, null)
      setIsLocked(true)
    }
    const handleEnded = (event: Event) => {
      const open = activeAccountOf(readAccounts())
      if (open?.token === refusedWithOf(event).token) void forgetAccount(open)
    }
    window.addEventListener(SESSION_LOCKED_EVENT, handleLocked)
    window.addEventListener(SESSION_ENDED_EVENT, handleEnded)
    return () => {
      window.removeEventListener(SESSION_LOCKED_EVENT, handleLocked)
      window.removeEventListener(SESSION_ENDED_EVENT, handleEnded)
    }
  }, [forgetAccount])

  // Unlocking and locking in another tab
  useEffect(
    () =>
      listenToTabs((message) => {
        const isOpen = message.userId === activeAccountOf(readAccounts())?.userId
        if (message.type === 'proof-wanted') {
          const unlockProof = readUnlockProof(message.userId)
          if (unlockProof) tellTabs({ type: 'proof', userId: message.userId, unlockProof })
        } else if (message.type === 'proof') {
          writeUnlockProof(message.userId, message.unlockProof)
          if (isOpen) setIsLocked(false)
        } else {
          writeUnlockProof(message.userId, null)
          if (isOpen) setIsLocked(true)
        }
      }),
    [],
  )

  // Ends the open account's unlock here, in every tab and on the backend. Locally even when the backend can't be reached
  const lock = useCallback(async () => {
    const open = activeAccountOf(readAccounts())
    if (!open?.hasPasscode) return
    try {
      await request('/auth/lock', { method: 'POST' })
    } catch (error) {
      console.error('[SESSION] The backend did not end the unlock', error)
    }
    writeUnlockProof(open.userId, null)
    tellTabs({ type: 'locked', userId: open.userId })
    setIsLocked(true)
  }, [])

  const unlock = useCallback(
    async (passcode: string) => {
      const open = activeAccountOf(readAccounts())
      if (!open) return
      const { unlockProof } = await request<{ unlockProof: string | null }>('/auth/unlock', {
        method: 'POST',
        body: { passcode },
      })
      writeUnlockProof(open.userId, unlockProof)
      if (unlockProof) tellTabs({ type: 'proof', userId: open.userId, unlockProof })
      // Null when the passcode was taken off elsewhere
      else updateList((current) => withSignedIn(current, { ...open, hasPasscode: false }))
      setIsLocked(false)
    },
    [updateList],
  )

  const setPasscode = useCallback(
    async (passcode: string | null) => {
      const open = activeAccountOf(readAccounts())
      if (!open) return
      const { unlockProof } = await request<{ unlockProof: string | null }>('/me/session/passcode', {
        method: 'PUT',
        body: { passcode },
      })
      writeUnlockProof(open.userId, unlockProof)
      if (unlockProof) tellTabs({ type: 'proof', userId: open.userId, unlockProof })
      updateList((current) => withSignedIn(current, { ...open, hasPasscode: passcode !== null }))
    },
    [updateList],
  )

  // Locks the account open now, so whoever uses the next can't come back to it
  const switchAccount = useCallback(
    async (nextUserId: string) => {
      await lock()
      setMe(null)
      setIsLocked(null)
      updateList((current) => ({ ...current, activeUserId: nextUserId }))
    },
    [lock, updateList],
  )

  // Adds the account, or gives one already here its new session, and opens it
  const signIn = useCallback(
    async (token: string) => {
      const signedIn = await request<Me>('/me', { token })
      await lock()
      const earlier = readAccounts().accounts.find(($account) => $account.userId === signedIn.user.id)
      updateList((current) =>
        withSignedIn(current, {
          userId: signedIn.user.id,
          token,
          databaseId: crypto.randomUUID(),
          summary: accountSummaryOf(signedIn),
          hasPasscode: signedIn.session.hasPasscode,
        }),
      )
      writeUnlockProof(signedIn.user.id, null)
      setIsLocked(null)
      setMe(signedIn)
      if (!earlier) return

      // Nobody here holds its token now, so it would only sit in their list of sessions
      request('/auth/sign-out', { method: 'POST', token: earlier.token }).catch((error: unknown) => {
        console.error('[SESSION] The backend did not end the earlier session', error)
      })
      await deleteDatabaseFiles(earlier.databaseId)
    },
    [lock, updateList],
  )

  // Signs the open account out, even when the backend can't be reached, so nobody here can use it after
  const signOut = useCallback(async () => {
    const open = activeAccountOf(readAccounts())
    if (!open) return
    try {
      await request('/auth/sign-out', { method: 'POST' })
    } catch (error) {
      console.error('[SESSION] The backend did not end the session', error)
    }
    await forgetAccount(open)
  }, [forgetAccount])

  const value = useMemo(
    () => ({
      accounts: list.accounts,
      account,
      token: account?.token ?? null,
      me,
      isLocked,
      signIn,
      switchAccount,
      signOut,
      lock,
      unlock,
      setPasscode,
      reloadMe,
      setClearLocalData,
    }),
    [
      list.accounts,
      account,
      me,
      isLocked,
      signIn,
      switchAccount,
      signOut,
      lock,
      unlock,
      setPasscode,
      reloadMe,
      setClearLocalData,
    ],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export const useSession = () => {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs a SessionProvider')
  return session
}
