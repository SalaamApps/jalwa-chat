import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { readSession, type Session, writeSession } from './sessionStorage.ts'
import endsSession from './endsSession.ts'
import { deleteCachedMe, deleteCachedMeExcept, readCachedMe, writeCachedMe } from './meCache.ts'
import { deleteAccountDatabase, deleteAccountDatabasesExcept } from '../sync/accountDatabases.ts'
import request from '../api/request.ts'
import { clearDownloads } from '../attachments/files.ts'

export type Me = {
  user: { id: string; email: string | null; name: string | null; preferred_name: string | null; title: string | null }
  organisations: { id: string; name: string; handle: string; role: string; status: string }[]
  workspaces: { id: string; organisation_id: string; name: string; role: string; expires_at: string | null }[]
  canCreateOrganisation: boolean
}

export type SignedInRequest = <Result = unknown>(
  path: string,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown },
) => Promise<Result>

type SessionContextValue = {
  // False until the stored session has been read, so the app never flashes the sign-in screen
  ready: boolean
  session: Session | null
  me: Me | null
  signIn: (session: Session) => Promise<void>
  signOut: () => Promise<void>
  // Asks the backend for `me` again, after something changes it such as joining a workspace
  reloadMe: () => Promise<void>
  request: SignedInRequest
}

const SessionContext = createContext<SessionContextValue | null>(null)

// The session token in secure storage, and who it belongs to with the names of their organisations and workspaces
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  // The session now in use, so an answer that arrives after a sign-out or a new sign-in can't touch the new session
  const currentSession = useRef<Session | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const stored = await readSession()
        currentSession.current = stored
        setSession(stored)
        if (stored) setMe(readCachedMe(stored.userId))
        deleteAccountDatabasesExcept(stored ? [stored.userId] : [])
        deleteCachedMeExcept(stored ? [stored.userId] : [])
      } catch (error) {
        console.warn('[SESSION] Could not read the stored session', error)
      } finally {
        setReady(true)
      }
    }
    void load()
  }, [])

  // Signs out on the phone and deletes the account's data from it, which the server still holds. The stored session
  // goes last, so if the app is closed part way, the next launch is still signed in and finishes the job
  const forget = useCallback(async () => {
    const forgotten = currentSession.current
    currentSession.current = null
    setSession(null)
    setMe(null)
    try {
      if (forgotten) {
        deleteCachedMe(forgotten.userId)
        await deleteAccountDatabase(forgotten.userId)
        // What they opened, so the next person to sign in on this phone can't
        await clearDownloads()
      }
    } catch (error) {
      console.error('[SESSION] Could not delete the database on the phone', error)
    } finally {
      await writeSession(null)
    }
  }, [])

  const signedInRequest = useCallback<SignedInRequest>(
    async (path, options) => {
      const token = session?.token
      try {
        return await request(path, { ...options, token })
      } catch (error) {
        if (endsSession(error) && token === currentSession.current?.token) await forget()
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

  const signIn = useCallback(async (newSession: Session) => {
    setMe(readCachedMe(newSession.userId))
    await writeSession(newSession)
    currentSession.current = newSession
    setSession(newSession)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await signedInRequest('/auth/sign-out', { method: 'POST' })
    } catch (error) {
      // Signed out on this phone either way. Offline, the server's session lives on until Sign out other devices ends it
      console.warn('[SESSION] Could not end the session on the server', error)
    } finally {
      await forget()
    }
  }, [signedInRequest, forget])

  const value = useMemo(
    () => ({ ready, session, me, signIn, signOut, reloadMe, request: signedInRequest }),
    [ready, session, me, signIn, signOut, reloadMe, signedInRequest],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export const useSession = () => {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider')
  return value
}
