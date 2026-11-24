import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { readSession, type Session, writeSession } from './sessionStorage.ts'
import endsSession from './endsSession.ts'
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
  // The token now in use, so an answer that arrives after a sign-out or a new sign-in can't touch the new session
  const currentToken = useRef<string | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const stored = await readSession()
        currentToken.current = stored?.token ?? null
        setSession(stored)
      } catch (error) {
        console.warn('[SESSION] Could not read the stored session', error)
      } finally {
        setReady(true)
      }
    }
    void load()
  }, [])

  const forget = useCallback(async () => {
    currentToken.current = null
    setSession(null)
    setMe(null)
    await writeSession(null)
  }, [])

  const signedInRequest = useCallback<SignedInRequest>(
    async (path, options) => {
      const token = session?.token
      try {
        return await request(path, { ...options, token })
      } catch (error) {
        if (endsSession(error) && token === currentToken.current) await forget()
        throw error
      }
    },
    [session, forget],
  )

  useEffect(() => {
    if (!session) return

    const loadMe = async () => {
      try {
        const loaded = await signedInRequest<Me>('/me')
        if (session.token === currentToken.current) setMe(loaded)
      } catch (error) {
        console.warn('[SESSION] Could not load the account', error)
      }
    }
    void loadMe()
  }, [session, signedInRequest])

  const signIn = useCallback(async (newSession: Session) => {
    await writeSession(newSession)
    currentToken.current = newSession.token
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
