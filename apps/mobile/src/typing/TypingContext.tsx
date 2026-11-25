import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { API_URL } from '../api/request.ts'

// How long someone shows as typing after their last event, and how often this phone says it is typing
const TYPING_SHOWN_MS = 5 * 1000
const TYPING_SEND_EVERY_MS = 3 * 1000
// Waits double after each failed try, up to the most, and start again from the least once connected
const RECONNECT_FIRST_MS = 3 * 1000
const RECONNECT_MOST_MS = 30 * 1000
// The backend closes with this for a missing or wrong token, so reconnecting with the same one is pointless
const CLOSE_UNAUTHENTICATED = 4001

type TypingEvent = { type: 'typing'; roomId: string; userId: string } | { type: 'ready' }

// Kept apart from who is typing, so the composer, which only sends, doesn't redraw on everyone else's typing
const SendTypingContext = createContext<((roomId: string) => void) | null>(null)
const TypingUsersContext = createContext<((roomId: string) => string[]) | null>(null)

const parse = (data: unknown): TypingEvent | null => {
  if (typeof data !== 'string') return null
  try {
    return JSON.parse(data) as TypingEvent
  } catch {
    return null
  }
}

/**
 * One WebSocket to the backend's typing hub for the signed-in account, as docs/architecture/typing.md describes.
 * Typing never touches the database. A socket that closes connects again, sooner when the app comes back to the
 * front.
 */
export const TypingProvider = ({ token, children }: { token: string; children: ReactNode }) => {
  const socketRef = useRef<WebSocket | null>(null)
  const lastSentAtByRoom = useRef(new Map<string, number>())
  const [typingUntil, setTypingUntil] = useState(new Map<string, number>())

  useEffect(() => {
    let closedByApp = false
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let reconnectAfter = RECONNECT_FIRST_MS
    const expiryTimers = new Set<ReturnType<typeof setTimeout>>()

    const connect = () => {
      clearTimeout(reconnectTimer)
      const socket = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/typing`)
      socket.onopen = () => {
        reconnectAfter = RECONNECT_FIRST_MS
        // The token goes in the first message, not the URL, so it is never logged
        socket.send(JSON.stringify({ type: 'auth', token }))
      }
      socket.onmessage = (event: { data: unknown }) => {
        const message = parse(event.data)
        if (message?.type !== 'typing') return
        const key = `${message.roomId}:${message.userId}`
        setTypingUntil((current) => new Map(current).set(key, Date.now() + TYPING_SHOWN_MS))
        // Drops the entry once it runs out, unless a newer event moved it on
        const timer = setTimeout(() => {
          expiryTimers.delete(timer)
          setTypingUntil((current) => {
            if ((current.get(key) ?? 0) > Date.now()) return current
            const next = new Map(current)
            next.delete(key)
            return next
          })
        }, TYPING_SHOWN_MS)
        expiryTimers.add(timer)
      }
      socket.onclose = (event) => {
        // An older socket can close after a newer one opened, so only forget this one
        if (socketRef.current !== socket) return
        socketRef.current = null
        if (closedByApp || event.code === CLOSE_UNAUTHENTICATED) return
        reconnectTimer = setTimeout(connect, reconnectAfter)
        reconnectAfter = Math.min(reconnectAfter * 2, RECONNECT_MOST_MS)
      }
      socketRef.current = socket
    }
    connect()

    // A socket can die quietly while the app is in the background, so coming back starts a fresh one
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || closedByApp) return
      const stale = socketRef.current
      socketRef.current = null
      stale?.close()
      reconnectAfter = RECONNECT_FIRST_MS
      connect()
    })

    return () => {
      closedByApp = true
      subscription.remove()
      clearTimeout(reconnectTimer)
      for (const timer of expiryTimers) clearTimeout(timer)
      socketRef.current?.close()
    }
  }, [token])

  const typingUserIds = useCallback(
    (roomId: string) =>
      [...typingUntil].filter(([key]) => key.startsWith(`${roomId}:`)).map(([key]) => key.slice(roomId.length + 1)),
    [typingUntil],
  )

  const sendTyping = useCallback((roomId: string) => {
    const lastSentAt = lastSentAtByRoom.current.get(roomId) ?? 0
    if (Date.now() - lastSentAt < TYPING_SEND_EVERY_MS) return
    if (socketRef.current?.readyState !== WebSocket.OPEN) return

    lastSentAtByRoom.current.set(roomId, Date.now())
    socketRef.current.send(JSON.stringify({ type: 'typing', roomId }))
  }, [])

  return (
    <SendTypingContext value={sendTyping}>
      <TypingUsersContext value={typingUserIds}>{children}</TypingUsersContext>
    </SendTypingContext>
  )
}

// Says the person is typing in a room, at most every few seconds. Not for a task's private thread, whose typing nobody sees
export const useSendTyping = () => {
  const sendTyping = useContext(SendTypingContext)
  if (!sendTyping) throw new Error('useSendTyping needs a TypingProvider')
  return sendTyping
}

// Who is typing in a room just now, by user id
export const useTypingUserIds = () => {
  const typingUserIds = useContext(TypingUsersContext)
  if (!typingUserIds) throw new Error('useTypingUserIds needs a TypingProvider')
  return typingUserIds
}

