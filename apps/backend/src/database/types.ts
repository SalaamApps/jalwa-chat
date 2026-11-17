import type { ColumnType, Generated, Insertable, Selectable } from 'kysely'

// Table types for both schemas. `app` holds what never reaches a device, and `sync` holds what PowerSync replicates.

type CreatedAt = ColumnType<Date, Date | undefined, never>
type UpdatedAt = ColumnType<Date, Date | undefined, Date>

export type UserTable = {
  id: Generated<string>

  email: string | null
  name: string | null
  preferred_name: string | null
  title: string | null

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
}

export type SessionTable = {
  id: Generated<string>
  user_id: string

  token_hash: string

  created_at: CreatedAt
  last_used_at: Generated<Date>
  revoked_at: Date | null
}

export type SignInCodeTable = {
  id: Generated<string>

  email: string
  code_hash: string

  failed_attempts: Generated<number>

  created_at: CreatedAt
  expires_at: Date
  used_at: Date | null
}

export type RateLimitTable = {
  key: string
  window_started_at: Date
  count: number
}

export type Database = {
  'app.user': UserTable
  'app.session': SessionTable
  'app.sign_in_code': SignInCodeTable
  'app.rate_limit': RateLimitTable
}

export type User = Selectable<UserTable>
export type NewUser = Insertable<UserTable>
export type Session = Selectable<SessionTable>
