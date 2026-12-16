import type { Kysely } from 'kysely'

/**
 * A passcode on a web session, for a computer several people share. While it has one, every request must carry the
 * proof the last unlock handed out, kept only as a hash, which ends after a while unused. See
 * docs/architecture/authentication.md.
 */
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.session')
    .addColumn('passcode_hash', 'text')
    .addColumn('unlock_proof_hash', 'text')
    .addColumn('unlock_proof_used_at', 'timestamptz')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.session')
    .dropColumn('passcode_hash')
    .dropColumn('unlock_proof_hash')
    .dropColumn('unlock_proof_used_at')
    .execute()
}
