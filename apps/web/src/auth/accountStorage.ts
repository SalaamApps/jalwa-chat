import type { AccountList } from '@jalwa/client/accountList'
import type { AccountSummary } from '@jalwa/client/accountSummaryOf'

export type WebAccount = {
  userId: string
  token: string
  // Names the account's database in this browser. New with each sign-in, so signing in again starts afresh
  databaseId: string
  // Its name and how it signs in, from its last `GET /me`, for the switcher and the lock screen
  summary: AccountSummary
  hasPasscode: boolean
}

export const ACCOUNTS_KEY = 'jalwa.accounts'

const EMPTY: AccountList<WebAccount> = { accounts: [], activeUserId: null }

/**
 * Every account signed in on this browser, and the one open, shared by its tabs. Anyone at the computer can read it,
 * which is why a session can have a passcode the backend checks: the token alone opens nothing then.
 */
export const readAccounts = (): AccountList<WebAccount> => {
  try {
    return (JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? 'null') as AccountList<WebAccount> | null) ?? EMPTY
  } catch {
    return EMPTY
  }
}

// A list that is there but unreadable, as when the browser stopped halfway through writing it
export const isAccountListUnreadable = () => {
  try {
    JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? 'null')
    return false
  } catch {
    return true
  }
}

export const writeAccounts = (list: AccountList<WebAccount>) => {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
}

export const activeAccountOf = ({ accounts, activeUserId }: AccountList<WebAccount>) =>
  accounts.find((account) => account.userId === activeUserId) ?? null

// The proof of the last unlock lives with the tab: a reload keeps it, and closing the tab loses it
const unlockProofKeyOf = (userId: string) => `jalwa.unlock.${userId}`

export const readUnlockProof = (userId: string) => sessionStorage.getItem(unlockProofKeyOf(userId))

export const writeUnlockProof = (userId: string, unlockProof: string | null) => {
  if (unlockProof) sessionStorage.setItem(unlockProofKeyOf(userId), unlockProof)
  else sessionStorage.removeItem(unlockProofKeyOf(userId))
}

// What a request signs in with: the open account's token, and its unlock proof when it has one
export const readCredentials = () => {
  const account = activeAccountOf(readAccounts())
  return account && { token: account.token, unlockProof: readUnlockProof(account.userId) }
}
