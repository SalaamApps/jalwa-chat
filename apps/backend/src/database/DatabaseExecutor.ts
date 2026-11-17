import type { Kysely, Transaction } from 'kysely'

import type { Database } from './types.ts'

// Either the database or a transaction. Functions that only read accept both.
export type DatabaseExecutor = Kysely<Database> | Transaction<Database>
