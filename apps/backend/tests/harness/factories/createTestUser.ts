import { randomUUID } from 'node:crypto'

import type { Kysely } from 'kysely'

import type { Database, NewUser } from '../../../src/database/types.ts'
import projectUserProfile from '../../../src/domains/accounts/projectUserProfile.ts'

// Inserts an email account directly, with the profile row signing in would project. Tests of signing in go through
// the real flow instead.
const createTestUser = (db: Kysely<Database>, overrides: Partial<NewUser> = {}) =>
  db.transaction().execute(async (trx) => {
    const user = await trx
      .insertInto('app.user')
      .values({ email: `${randomUUID()}@example.com`, name: 'Test User', ...overrides })
      .returningAll()
      .executeTakeFirstOrThrow()
    await projectUserProfile(trx, user.id)
    return user
  })

export default createTestUser
