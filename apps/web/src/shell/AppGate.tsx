import setupMessageSearch from '@jalwa/client/setupMessageSearch'
import { PowerSyncContext } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/web'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import request from '../api/request.ts'
import { readAccounts, type WebAccount } from '../auth/accountStorage.ts'
import ChoosePasswordScreen from '../auth/ChoosePasswordScreen.tsx'
import KeepAccountScreen from '../auth/KeepAccountScreen.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import { Button } from '../components/ui/button.tsx'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../components/ui/empty.tsx'
import { TypingProvider } from '../data/TypingContext.tsx'
import LockScreen from '../lock/LockScreen.tsx'
import useIdleLock from '../lock/useIdleLock.ts'
import createDatabase, { connectDatabase } from '../powersync/createDatabase.ts'
import { canKeepFiles, deleteDatabaseFiles } from '../powersync/databaseFiles.ts'
import LoadingScreen from './LoadingScreen.tsx'

// The pages for someone signed in: the lock screen while their account is locked, keeping an account they asked to
// delete, choosing a password in place of a sign-in slip's, else its database and typing hub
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
  if (me.user.deletionDueAt) return <KeepAccountScreen deletionDueAt={me.user.deletionDueAt} />
  if (me.user.mustChangePassword) return <ChoosePasswordScreen />

  return <OpenAccount key={account.databaseId} account={account} />
}

export default AppGate

type OpenAccountProps = { account: WebAccount }

type Failure = 'unreachable' | 'unopenable' | 'private'

const FAILURE_TEXTS: Record<Failure, { title: string; description: string }> = {
  unreachable: { title: 'Jalwa can’t reach the server', description: 'Check this computer is online, then try again.' },
  unopenable: {
    title: 'Jalwa can’t open its data',
    description: 'Try again. If it still fails, this browser may not allow it: try another.',
  },
  private: {
    title: 'Open Jalwa in a normal window',
    description:
      'This window can’t keep Jalwa’s messages on the computer, as happens in a private window or a browser set to keep nothing.',
  },
}

// Set while a database that wouldn't open is started afresh, so a second failure shows an error, not endless reloads
const reopeningKeyOf = (databaseId: string) => `jalwa.reopening.${databaseId}`

/**
 * The open account's database, opened with the key its unlocked session gets from the backend, and closed when it
 * locks or another account opens, which forgets the key. A signed-out account's is deleted once closed.
 */
const OpenAccount = ({ account }: OpenAccountProps) => {
  const { setClearLocalData } = useSession()
  const [db, setDb] = useState<PowerSyncDatabase | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  useIdleLock(account.hasPasscode)

  useEffect(() => {
    let isCancelled = false
    // A function, as TypeScript can't see the cleanup change the flag between awaits
    const isCurrent = () => !isCancelled
    let database: PowerSyncDatabase | null = null

    const open = async () => {
      if (!(await canKeepFiles())) {
        if (isCurrent()) setFailure('private')
        return
      }
      let databaseKey: string
      try {
        ;({ databaseKey } = await request<{ databaseKey: string }>('/sync/token'))
      } catch (error) {
        console.error('[DATABASE] Could not get the database key', error)
        if (isCurrent()) setFailure('unreachable')
        return
      }
      if (!isCurrent()) return
      database = createDatabase({ databaseId: account.databaseId, encryptionKey: databaseKey })
      const reopeningKey = reopeningKeyOf(account.databaseId)
      try {
        await database.init()
      } catch (error) {
        if (!isCurrent()) return
        console.error('[DATABASE] Could not open the database', error)
        if (sessionStorage.getItem(reopeningKey)) {
          setFailure('unopenable')
          return
        }

        // Most likely the key no longer opens it, as when SECRET_KEY changed, so it starts afresh, once. The worker
        // holding the file has to go too, which only a reload does
        sessionStorage.setItem(reopeningKey, '1')
        await database.close().catch(() => undefined)
        await deleteDatabaseFiles(account.databaseId)
        location.reload()
        return
      }
      sessionStorage.removeItem(reopeningKey)
      // Before anything reads it, as on the phone
      await setupMessageSearch(database)
      if (!isCurrent()) return
      setDb(database)
      void connectDatabase(database)
    }

    open().catch((error: unknown) => {
      console.error('[DATABASE] Could not open the database', error)
      if (isCurrent()) setFailure('unopenable')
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

  if (failure) {
    return (
      <Empty className='h-dvh'>
        <EmptyHeader>
          <EmptyTitle>{FAILURE_TEXTS[failure].title}</EmptyTitle>
          <EmptyDescription>{FAILURE_TEXTS[failure].description}</EmptyDescription>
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
