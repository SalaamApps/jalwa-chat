import { randomUUID } from 'node:crypto'

import type { Kysely } from 'kysely'

import type { Database, NewUser } from '../../../src/database/types.ts'

// Inserts an email account directly. Tests of signing in go through the real flow instead.
const createTestUser = async (db: Kysely<Database>, overrides: Partial<NewUser> = {}) =>
  db
    .insertInto('app.user')
    .values({ email: `${randomUUID()}@example.com`, name: 'Test User', ...overrides })
    .returningAll()
    .executeTakeFirstOrThrow()

export default createTestUser
