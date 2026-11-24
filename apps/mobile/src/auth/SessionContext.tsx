import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import { readSession, type Session, writeSession } from './sessionStorage.ts'
import ApiError from '../api/ApiError.ts'
import request from '../api/request.ts'

export type Me = {
  user: { id: string; email: string | null; name: string | null; preferred_name: string | null; title: string | null }
  organisations: { id: string; name: string; handle: string; role: string; status: string }[]
  workspaces: { id: string; organisation_id: string; name: string; role: string; expires_at: string | null }[]
}

type SignedInRequest = <Result = unknown>(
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
  request: SignedInRequest
}

const SessionContext = createContext<SessionContextValue | null>(null)

// The session token in secure storage, and who it belongs to with the names of their organisations and workspaces
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        setSession(await readSession())
      } catch (error) {
        console.warn('[SESSION] Could not read the stored session', error)
      } finally {
        setReady(true)
      }
    }
    void load()
  }, [])

  const forget = useCallback(async () => {
    setSession(null)
    setMe(null)
    await writeSession(null)
  }, [])

  // Only the backend saying the session has ended signs out. Being offline or a server error never does
  const signedInRequest = useCallback<SignedInRequest>(
    async (path, options) => {
      try {
        return await request(path, { ...options, token: session?.token })
      } catch (error) {
        if (error instanceof ApiError && error.code === 'unauthenticated') await forget()
        throw error
      }
    },
    [session, forget],
  )

  useEffect(() => {
    if (!session) return

    const loadMe = async () => {
      try {
        setMe(await signedInRequest<Me>('/me'))
      } catch (error) {
        console.warn('[SESSION] Could not load the account', error)
      }
    }
    void loadMe()
  }, [session, signedInRequest])

  const signIn = useCallback(async (newSession: Session) => {
    await writeSession(newSession)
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
    () => ({ ready, session, me, signIn, signOut, request: signedInRequest }),
    [ready, session, me, signIn, signOut, signedInRequest],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export const useSession = () => {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider')
  return value
}
