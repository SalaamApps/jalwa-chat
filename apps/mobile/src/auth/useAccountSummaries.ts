import { useMemo } from 'react'

import accountSummaryOf, { type AccountSummary } from '@jalwa/client/accountSummaryOf'
import { readCachedMe } from './meCache.ts'
import { useSession } from './SessionContext.tsx'
import type { Account } from './sessionStorage.ts'
import { usePushState } from '../notifications/pushState.ts'

export type AccountRow = Account & AccountSummary & { isOpen: boolean; unreadRooms: number }

// Every account on the phone, as the switcher shows it: the open one from its live `me`, the others from the phone
const useAccountSummaries = (): AccountRow[] => {
  const { accounts, session, me } = useSession()
  const { unreadRoomIds } = usePushState()
  // Read once per change of accounts, not on every unread count
  const summaries = useMemo(
    () => new Map(accounts.map((account) => [account.userId, accountSummaryOf(readCachedMe(account.userId))])),
    [accounts],
  )

  return useMemo(
    () =>
      accounts.map((account) => {
        const isOpen = account.userId === session?.userId
        const summary = isOpen ? accountSummaryOf(me) : summaries.get(account.userId)
        return {
          ...account,
          ...(summary ?? accountSummaryOf(null)),
          isOpen,
          unreadRooms: unreadRoomIds[account.userId]?.length ?? 0,
        }
      }),
    [accounts, session, me, summaries, unreadRoomIds],
  )
}

export default useAccountSummaries
