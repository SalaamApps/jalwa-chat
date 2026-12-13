import { upgradeWebSocket } from '@hono/node-server'
import { Hono } from 'hono'
import type { Kysely } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import findSessionByToken from '../../domains/accounts/findSessionByToken.ts'
import SessionLockedError from '../../errors/SessionLockedError.ts'
import type { TypingConnection, TypingHub } from '../../typing/createTypingHub.ts'
import type { AppEnv } from '../app.ts'

// A connection that has not signed in by then is closed
const AUTH_WAIT_MS = 10 * 1000
// Closed for a missing or wrong token. The app signs in again rather than reconnecting with the same one.
const CLOSE_UNAUTHENTICATED = 4001

const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth'),
    token: z.string().min(1).max(200),
    // For a session with a passcode, the proof of the last unlock
    unlockProof: z.string().min(1).max(200).nullable().optional(),
  }),
  z.object({ type: z.literal('typing'), roomId: z.uuid() }),
])

/**
 * Typing indicators, over a WebSocket since React Native has no EventSource. The first message signs in with the
 * session token, kept out of the URL so it is never logged. Then the app sends `{ type: 'typing', roomId }` every few
 * seconds while someone types, and receives `{ type: 'typing', roomId, userId }` for others, showing each for a few
 * seconds after the last.
 */
const createTypingRoutes = (hub: TypingHub, db: Kysely<Database>) =>
  new Hono<AppEnv>().get(
    '/',
    upgradeWebSocket(() => {
      let connection: TypingConnection | null = null
      let closed = false
      let signingIn = false
      let authTimer: ReturnType<typeof setTimeout> | undefined

      return {
        onOpen: (_event, ws) => {
          authTimer = setTimeout(() => {
            ws.close(CLOSE_UNAUTHENTICATED, 'Sign in first')
          }, AUTH_WAIT_MS)
        },
        onMessage: (event: { data: unknown }, ws) => {
          const handle = async () => {
            const parsed = ClientMessageSchema.safeParse(parseJson(event.data))
            if (!parsed.success) return

            if (parsed.data.type === 'auth') {
              if (connection || signingIn) return
              signingIn = true
              const session = await findSessionByToken(db, parsed.data.token, {
                unlockProof: parsed.data.unlockProof ?? null,
              }).catch((error: unknown) => {
                if (error instanceof SessionLockedError) return null
                throw error
              })
              if (!session) {
                ws.close(CLOSE_UNAUTHENTICATED, 'Sign in again')
                return
              }
              clearTimeout(authTimer)
              const ready: TypingConnection = {
                send: (data) => {
                  ws.send(data)
                },
                close: () => {
                  ws.close(CLOSE_UNAUTHENTICATED, 'Sign in again')
                },
              }
              if (!(await hub.connect(ready, session))) return
              // The socket may have closed while this read who the person is
              if (closed) {
                hub.disconnect(ready)
                return
              }
              connection = ready
              ws.send(JSON.stringify({ type: 'ready' }))
            } else if (connection) {
              await hub.typing(connection, parsed.data.roomId)
            }
          }
          handle().catch((error: unknown) => {
            console.error('[TYPING] Could not handle a message', error)
          })
        },
        onClose: () => {
          closed = true
          clearTimeout(authTimer)
          if (connection) hub.disconnect(connection)
        },
      }
    }),
  )

export default createTypingRoutes

const parseJson = (data: unknown): unknown => {
  try {
    return typeof data === 'string' ? JSON.parse(data) : null
  } catch {
    return null
  }
}
