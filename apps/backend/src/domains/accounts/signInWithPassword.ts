import { randomBytes } from 'node:crypto'

import { hash, verify } from '@node-rs/argon2'
import { MemberStatus } from '@jalwa/shared/roles'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidCredentialsError from '../../errors/InvalidCredentialsError.ts'
import { PASSWORD_SIGN_INS_PER_ACCOUNT } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import createSession from './createSession.ts'
import normaliseUsername from './normaliseUsername.ts'
import verifyScryptPassword from './verifyScryptPassword.ts'

type SignInWithPassword = {
  handle: string
  username: string
  password: string
}

// Verifying a hash takes a noticeable time, so a request for a username that does not exist verifies this one too,
// and the response time does not reveal which usernames exist
const DUMMY_HASH = hash(randomBytes(16).toString('hex'))

/**
 * Signs in a managed account. Any failure gives the same error, so it never reveals whether the organisation or
 * username exists. A suspended account cannot sign in.
 */
const signInWithPassword = async (db: Kysely<Database>, { handle, username, password }: SignInWithPassword) => {
  const normalisedHandle = handle.trim().toLowerCase()
  const normalisedUsername = normaliseUsername(username)
  await consumeRateLimit(db, `password:${normalisedHandle}:${normalisedUsername}`, PASSWORD_SIGN_INS_PER_ACCOUNT)

  const account = await db
    .selectFrom('sync.organisation_member')
    .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
    .innerJoin('app.user', 'app.user.id', 'sync.organisation_member.user_id')
    .innerJoin('app.password_credential', 'app.password_credential.user_id', 'sync.organisation_member.user_id')
    .select(['app.user.id', 'app.password_credential.password_hash', 'sync.organisation_member.status'])
    .where('app.organisation.handle', '=', normalisedHandle)
    .where('app.organisation.deleted_at', 'is', null)
    .where('sync.organisation_member.username', '=', normalisedUsername)
    .where('sync.organisation_member.managed', '=', true)
    .where('app.user.deleted_at', 'is', null)
    .executeTakeFirst()

  const stored = account?.password_hash ?? (await DUMMY_HASH)
  const isScrypt = stored.startsWith('scrypt$')
  const passwordMatches = isScrypt
    ? await verifyScryptPassword(stored, password)
    : await verify(stored, password).catch(() => false)

  if (!account || !passwordMatches) throw new InvalidCredentialsError()
  if (account.status !== MemberStatus.active) throw new InvalidCredentialsError()

  // An account brought from Maktab Chat moves to argon2id the first time it signs in
  if (isScrypt) {
    await db
      .updateTable('app.password_credential')
      .set({ password_hash: await hash(password), updated_at: new Date() })
      .where('user_id', '=', account.id)
      .execute()
  }

  const token = await createSession(db, account.id)
  return { token, userId: account.id }
}

export default signInWithPassword
