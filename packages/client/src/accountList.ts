// Every account on a device, in the order they were added, and the one open. Each app keeps more on an account
export type AccountList<Account extends { userId: string }> = { accounts: Account[]; activeUserId: string | null }

/** The accounts after signing in: a new account added at the end, or one already here given its new token, and open. */
export const withSignedIn = <Account extends { userId: string }>(
  { accounts }: AccountList<Account>,
  signedIn: Account,
): AccountList<Account> => ({
  accounts: accounts.some((account) => account.userId === signedIn.userId)
    ? accounts.map((account) => (account.userId === signedIn.userId ? { ...account, ...signedIn } : account))
    : [...accounts, signedIn],
  activeUserId: signedIn.userId,
})

/** The accounts without one: if it was open, the first left opens, or none when it was the last. */
export const without = <Account extends { userId: string }>(
  { accounts, activeUserId }: AccountList<Account>,
  userId: string,
): AccountList<Account> => {
  const remaining = accounts.filter((account) => account.userId !== userId)
  return {
    accounts: remaining,
    activeUserId: activeUserId === userId ? (remaining[0]?.userId ?? null) : activeUserId,
  }
}
