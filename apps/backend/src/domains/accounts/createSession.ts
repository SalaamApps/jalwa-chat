import { randomBytes } from 'node:crypto'

import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import hashSecret from './hashSecret.ts'

const SESSION_TOKEN_BYTES = 32

/**
 * Starts a session for the user and returns its bearer token. Only the token's hash is stored, so this is the only
 * time the token exists in full.
 */
const createSession = async (db: Kysely<Database> | Transaction<Database>, userId: string): Promise<string> => {
  const token = randomBytes(SESSION_TOKEN_BYTES).toString('base64url')

  await db
    .insertInto('app.session')
    .values({ user_id: userId, token_hash: hashSecret(token) })
    .execute()

  return token
}

export default createSession
