import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import { readToken, TOKEN_KEY, writeToken } from './tokenStorage.ts'
import ApiError from '../api/ApiError.ts'
import request from '../api/request.ts'

export type Me = {
  user: { id: string; email: string | null; name: string | null; preferred_name: string | null; title: string | null }
  organisations: { id: string; name: string; handle: string; role: string; status: string }[]
  workspaces: { id: string; organisation_id: string; name: string; role: string; expires_at: string | null }[]
}

type SessionContextValue = {
  token: string | null
  me: Me | null
  signIn: (token: string) => void
  signOut: () => Promise<void>
  reloadMe: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

// The session token, and who it belongs to with the names of their organisations and workspaces, which never sync
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState(readToken)
  const [me, setMe] = useState<Me | null>(null)

  const forget = useCallback(() => {
    writeToken(null)
    setToken(null)
    setMe(null)
  }, [])

  const reloadMe = useCallback(async () => {
    try {
      setMe(await request<Me>('/me'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) forget()
      else throw error
    }
  }, [forget])

  useEffect(() => {
    if (token) void reloadMe()
  }, [token, reloadMe])

  // Signing in or out in another tab reaches this one, which the browser tells when the stored token changes
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== TOKEN_KEY) return
      setToken(readToken())
      setMe(null)
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const signIn = useCallback((newToken: string) => {
    writeToken(newToken)
    setToken(newToken)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await request('/auth/sign-out', { method: 'POST' })
    } finally {
      forget()
    }
  }, [forget])

  const value = useMemo(() => ({ token, me, signIn, signOut, reloadMe }), [token, me, signIn, signOut, reloadMe])

  return <SessionContext value={value}>{children}</SessionContext>
}

export const useSession = () => {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs a SessionProvider')
  return session
}
