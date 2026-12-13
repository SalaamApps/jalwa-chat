import { PowerSyncContext } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/web'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import request from '../api/request.ts'
import { readAccounts, type WebAccount } from '../auth/accountStorage.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { Button } from '../components/ui/button.tsx'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../components/ui/empty.tsx'
import { TypingProvider } from '../data/TypingContext.tsx'
import LockScreen from '../lock/LockScreen.tsx'
import useIdleLock from '../lock/useIdleLock.ts'
import createDatabase, { connectDatabase } from '../powersync/createDatabase.ts'
import { deleteDatabaseFiles } from '../powersync/databaseFiles.ts'
import LoadingScreen from './LoadingScreen.tsx'

// The pages for someone signed in: the lock screen while their account is locked, else its database and typing hub
const AppGate = () => {
  const { account, me, isLocked } = useSession()
  const navigate = useNavigate()

  // The last account here signed out, in this tab or another
  useEffect(() => {
    if (!account) void navigate({ to: '/sign-in', replace: true })
  }, [account, navigate])

  if (!account || isLocked === null) return <LoadingScreen />
  if (isLocked) return <LockScreen />
  if (me?.user.id !== account.userId) return <LoadingScreen />

  return <OpenAccount key={account.databaseId} account={account} />
}

export default AppGate

type OpenAccountProps = { account: WebAccount }

/**
 * The open account's database, opened with the key its unlocked session gets from the backend, and closed when it
 * locks or another account opens, which forgets the key. A signed-out account's is deleted once closed.
 */
const OpenAccount = ({ account }: OpenAccountProps) => {
  const { setClearLocalData } = useSession()
  const [db, setDb] = useState<PowerSyncDatabase | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  useIdleLock(account.hasPasscode)

  useEffect(() => {
    let isCancelled = false
    // A function, as TypeScript can't see the cleanup change the flag between awaits
    const isCurrent = () => !isCancelled
    let database: PowerSyncDatabase | null = null

    const open = async () => {
      const { databaseKey } = await request<{ databaseKey: string }>('/sync/token')
      if (!isCurrent()) return
      database = createDatabase({ databaseId: account.databaseId, encryptionKey: databaseKey })
      try {
        await database.init()
      } catch (error) {
        if (!isCurrent()) return
        // The key no longer opens it, as when SECRET_KEY changed, so it starts afresh. The worker holding the file
        // has to go too, which only a reload does
        console.error('[DATABASE] Could not open the database, so it syncs again', error)
        await database.close().catch(() => undefined)
        await deleteDatabaseFiles(account.databaseId)
        location.reload()
        return
      }
      if (!isCurrent()) return
      setDb(database)
      void connectDatabase(database)
    }

    open().catch((error: unknown) => {
      console.error('[DATABASE] Could not open the database', error)
      if (isCurrent()) setHasFailed(true)
    })

    return () => {
      isCancelled = true
      setDb(null)
      void database?.close().then(async () => {
        // Signed out, so nothing of it stays
        const isStillHere = readAccounts().accounts.some(($account) => $account.databaseId === account.databaseId)
        if (!isStillHere) await deleteDatabaseFiles(account.databaseId)
      })
    }
  }, [account.databaseId])

  useEffect(() => {
    if (!db) return
    // Closed already when this tab signed out a moment ago, its session ending under a request in flight
    setClearLocalData(async () => {
      if (!db.closed) await db.disconnectAndClear()
    })
    return () => {
      setClearLocalData(null)
    }
  }, [db, setClearLocalData])

  if (hasFailed) {
    return (
      <Empty className='h-dvh'>
        <EmptyHeader>
          <EmptyTitle>Jalwa can't reach the server</EmptyTitle>
          <EmptyDescription>Check this computer is online, then try again.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            onClick={() => {
              location.reload()
            }}
          >
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  if (!db) return <LoadingScreen />

  return (
    <PowerSyncContext value={db}>
      <TypingProvider>
        <Outlet />
      </TypingProvider>
    </PowerSyncContext>
  )
}
