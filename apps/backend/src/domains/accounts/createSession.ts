import { randomBytes } from 'node:crypto'

import { type Kysely, sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import hashSecret from './hashSecret.ts'

const SESSION_TOKEN_BYTES = 32

/**
 * Starts a session for the user and returns its bearer token. Only the token's hash is stored, so this is the only
 * time the token exists in full. A first sign-in is recorded, and marked in each room, so read lists stop greying the
 * person out.
 */
const createSession = async (db: Kysely<Database> | Transaction<Database>, userId: string): Promise<string> => {
  const token = randomBytes(SESSION_TOKEN_BYTES).toString('base64url')

  await db
    .insertInto('app.session')
    .values({ user_id: userId, token_hash: hashSecret(token) })
    .execute()

  const firstSignIn = await db
    .updateTable('app.user')
    .set({ first_signed_in_at: sql<Date>`now()` })
    .where('id', '=', userId)
    .where('first_signed_in_at', 'is', null)
    .returning('id')
    .executeTakeFirst()

  // In each room's current period, where people added from when they joined read the member list
  if (firstSignIn) {
    await db
      .updateTable('sync.room_member as member')
      .from('app.room as room')
      .set({ has_signed_in: true, room_period_id: sql<string>`room.current_period_id` })
      .whereRef('room.id', '=', 'member.room_id')
      .where('member.user_id', '=', userId)
      .where('member.left_at', 'is', null)
      .execute()
  }

  return token
}

export default createSession
