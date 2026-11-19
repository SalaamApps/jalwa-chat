import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { readToken } from '../auth/tokenStorage.ts'

// How long someone shows as typing after their last event, and how often this device says it is typing
const TYPING_SHOWN_MS = 5 * 1000 // 5 secs
const TYPING_SEND_EVERY_MS = 3 * 1000 // 3 secs
const RECONNECT_AFTER_MS = 3 * 1000 // 3 secs
// The backend closes with this for a missing or wrong token, so reconnecting with the same one is pointless
const CLOSE_UNAUTHENTICATED = 4001

type TypingEvent = { type: 'typing'; roomId: string; userId: string }

type TypingContextValue = {
  typingUserIds: (roomId: string) => string[]
  sendTyping: (roomId: string) => void
}

const TypingContext = createContext<TypingContextValue | null>(null)

// One WebSocket to the backend's typing hub for the whole app, signed in with the session token
export const TypingProvider = ({ children }: { children: ReactNode }) => {
  const socketRef = useRef<WebSocket | null>(null)
  const lastSentAtByRoom = useRef(new Map<string, number>())
  const [typingUntil, setTypingUntil] = useState(new Map<string, number>())
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let closedByApp = false
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined

    const connect = () => {
      const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/typing`)
      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'auth', token: readToken() }))
      }
      socket.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as TypingEvent | { type: 'ready' }
        if (message.type !== 'typing') return
        setTypingUntil((current) =>
          new Map(current).set(`${message.roomId}:${message.userId}`, Date.now() + TYPING_SHOWN_MS),
        )
      }
      socket.onclose = (event) => {
        // An older socket can close after a newer one opened, so only forget this one
        if (socketRef.current === socket) socketRef.current = null
        if (!closedByApp && event.code !== CLOSE_UNAUTHENTICATED) {
          reconnectTimer = setTimeout(connect, RECONNECT_AFTER_MS)
        }
      }
      socketRef.current = socket
    }
    connect()

    const ticker = setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => {
      closedByApp = true
      clearTimeout(reconnectTimer)
      clearInterval(ticker)
      socketRef.current?.close()
    }
  }, [])

  const typingUserIds = useCallback(
    (roomId: string) =>
      [...typingUntil]
        .filter(([key, until]) => key.startsWith(`${roomId}:`) && until > now)
        .map(([key]) => key.slice(roomId.length + 1)),
    [typingUntil, now],
  )

  const sendTyping = useCallback((roomId: string) => {
    const lastSentAt = lastSentAtByRoom.current.get(roomId) ?? 0
    if (Date.now() - lastSentAt < TYPING_SEND_EVERY_MS) return
    if (socketRef.current?.readyState !== WebSocket.OPEN) return

    lastSentAtByRoom.current.set(roomId, Date.now())
    socketRef.current.send(JSON.stringify({ type: 'typing', roomId }))
  }, [])

  const value = useMemo(() => ({ typingUserIds, sendTyping }), [typingUserIds, sendTyping])

  return <TypingContext value={value}>{children}</TypingContext>
}

export const useTyping = () => {
  const typing = useContext(TypingContext)
  if (!typing) throw new Error('useTyping needs a TypingProvider')
  return typing
}
