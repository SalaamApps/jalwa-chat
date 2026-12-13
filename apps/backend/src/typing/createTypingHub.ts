import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import loadActor from '../permissions/loadActor.ts'

// How often a connection's session, access and hidden people are read again, so someone signed out or removed from a
// room stops seeing it
const REFRESH_MS = 2 * 60 * 1000
// Apps send a typing event every few seconds while someone types. More than one a second is dropped.
const TYPING_MIN_GAP_MS = 1000

type RoomTarget = { type: 'room'; organisationId: string; workspaceId: string; roomId: string }

export type TypingConnection = {
  send: (data: string) => void
  // Ends the socket, once its session has been signed out
  close: () => void
}

type Connected = {
  connection: TypingConnection
  sessionId: string
  actor: Actor
  hiddenUserIds: ReadonlySet<string>
  lastTypedAt: number
  refreshedAt: number
}

/**
 * Passes typing events between the connections of one backend instance, in memory. Nothing touches the database but
 * reading who may do what. A connection is filed under each room it can read and each workspace it can read every
 * room of, so an event reaches only connections that might see it, which are checked again before it is sent.
 *
 * shortcut: in memory, so it works with one backend instance only. A small bus between instances comes when there are
 * several.
 */
const createTypingHub = (db: Kysely<Database>) => {
  const connected = new Map<TypingConnection, Connected>()
  const byRoom = new Map<string, Set<Connected>>()
  const byWorkspace = new Map<string, Set<Connected>>()
  const targets = new Map<string, RoomTarget>()

  const file = (index: Map<string, Set<Connected>>, key: string, entry: Connected) => {
    const entries = index.get(key) ?? new Set()
    entries.add(entry)
    index.set(key, entries)
  }
  const unfile = (entry: Connected) => {
    for (const index of [byRoom, byWorkspace]) {
      for (const [key, entries] of index) {
        if (entries.delete(entry) && entries.size === 0) index.delete(key)
      }
    }
  }

  const disconnect = (connection: TypingConnection) => {
    const entry = connected.get(connection)
    if (!entry) return
    unfile(entry)
    connected.delete(connection)
  }

  // Reads the connection's access again. Returns false, and closes it, once its session has ended or been locked.
  const load = async (entry: Connected): Promise<boolean> => {
    const [session, actor, hidden] = await Promise.all([
      db
        .selectFrom('app.session')
        .select(['passcode_hash', 'unlock_proof_hash'])
        .where('id', '=', entry.sessionId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst(),
      loadActor(db, entry.actor.userId),
      db.selectFrom('sync.hidden_person').select('hidden_user_id').where('user_id', '=', entry.actor.userId).execute(),
    ])
    // Locked on Lock now or on switching accounts. An unlock that only ran out lasts until the client closes it
    if (!session || (session.passcode_hash && !session.unlock_proof_hash)) {
      disconnect(entry.connection)
      entry.connection.close()
      return false
    }

    unfile(entry)
    entry.actor = actor
    entry.hiddenUserIds = new Set(hidden.map((row) => row.hidden_user_id))
    entry.refreshedAt = Date.now()
    for (const roomId of actor.rooms.keys()) file(byRoom, roomId, entry)
    for (const [workspaceId, workspace] of actor.workspaces) {
      const target = { type: 'workspace' as const, organisationId: workspace.organisationId, workspaceId }
      if (can(actor, 'room.read_all', target)) file(byWorkspace, workspaceId, entry)
    }
    return true
  }

  // Only rooms that exist are kept, so typing to made-up ids cannot grow this without end
  const findTarget = async (roomId: string): Promise<RoomTarget | null> => {
    const cached = targets.get(roomId)
    if (cached) return cached

    const room = await db
      .selectFrom('app.room')
      .select(['organisation_id', 'workspace_id'])
      .where('id', '=', roomId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!room) return null

    const target: RoomTarget = {
      type: 'room',
      organisationId: room.organisation_id,
      workspaceId: room.workspace_id,
      roomId,
    }
    targets.set(roomId, target)
    return target
  }

  return {
    // Returns false, having closed the connection, if the session ended while it was read
    connect: async (connection: TypingConnection, session: { id: string; userId: string }) => {
      const entry: Connected = {
        connection,
        sessionId: session.id,
        actor: { userId: session.userId, organisations: new Map(), workspaces: new Map(), rooms: new Map() },
        hiddenUserIds: new Set(),
        lastTypedAt: 0,
        refreshedAt: 0,
      }
      if (!(await load(entry))) return false

      connected.set(connection, entry)
      return true
    },

    disconnect,

    // Passes on that the connection's person is typing in a room, if they may post there
    typing: async (connection: TypingConnection, roomId: string) => {
      const sender = connected.get(connection)
      if (!sender || Date.now() - sender.lastTypedAt < TYPING_MIN_GAP_MS) return
      sender.lastTypedAt = Date.now()
      if (Date.now() - sender.refreshedAt > REFRESH_MS && !(await load(sender))) return

      const target = await findTarget(roomId)
      if (!target || !can(sender.actor, 'message.post', target)) return

      const event = JSON.stringify({ type: 'typing', roomId, userId: sender.actor.userId })
      const recipients = new Set([...(byRoom.get(roomId) ?? []), ...(byWorkspace.get(target.workspaceId) ?? [])])
      for (const recipient of recipients) {
        if (recipient.actor.userId === sender.actor.userId) continue
        // Read again in the background, so a big room's event is not held up. This event uses what is known now.
        if (Date.now() - recipient.refreshedAt > REFRESH_MS) {
          recipient.refreshedAt = Date.now()
          load(recipient).catch((error: unknown) => {
            console.error('[TYPING] Could not read access again', error)
          })
        }
        if (recipient.hiddenUserIds.has(sender.actor.userId)) continue
        if (!can(recipient.actor, 'room.read', target)) continue
        try {
          recipient.connection.send(event)
        } catch {
          // A socket that closed and has not been disconnected yet. The rest still get the event.
          disconnect(recipient.connection)
        }
      }
    },
  }
}

export type TypingHub = ReturnType<typeof createTypingHub>

export default createTypingHub
