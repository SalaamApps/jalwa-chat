import type { Session, StoredAccounts } from './sessionStorage.ts'

/** The accounts after signing in: a new account added at the end, or one already here given its new token, and open. */
export const withSignedIn = ({ accounts }: StoredAccounts, session: Session): StoredAccounts => ({
  accounts: accounts.some((account) => account.userId === session.userId)
    ? accounts.map((account) => (account.userId === session.userId ? { ...account, ...session } : account))
    : [...accounts, session],
  activeUserId: session.userId,
})

/** The accounts without one: if it was open, the first left opens, or none when it was the last. */
export const without = ({ accounts, activeUserId }: StoredAccounts, userId: string): StoredAccounts => {
  const remaining = accounts.filter((account) => account.userId !== userId)
  return {
    accounts: remaining,
    activeUserId: activeUserId === userId ? (remaining[0]?.userId ?? null) : activeUserId,
  }
}
