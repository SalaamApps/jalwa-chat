import type { Kysely, SqlBool } from 'kysely'

import type { Database } from '../../database/types.ts'
import SessionLockedError from '../../errors/SessionLockedError.ts'
import hashSecret from './hashSecret.ts'

const LAST_USED_PRECISION_MS = 60 * 1000 // 1 min
// An unlock lasts this long unused. The web app locks itself sooner, after 5 minutes without a key press or click
export const UNLOCK_LASTS_MS = 15 * 60 * 1000 // 15 mins

type FindSessionOptions = {
  // The proof of the last unlock, which a session with a passcode must carry
  unlockProof?: string | null
  // For unlocking and signing out, the only things a locked session may do
  allowLocked?: boolean
}

/**
 * Finds the live session a bearer token belongs to, or null. A revoked session or a deleted account has none. A
 * session with a passcode throws SessionLockedError without a proof of an unlock in the last 15 minutes, so the token
 * alone, which anyone at a shared computer can read, opens nothing. Every way in calls this, so none skips the check.
 */
const findSessionByToken = async (
  db: Kysely<Database>,
  token: string,
  { unlockProof = null, allowLocked = false }: FindSessionOptions = {},
) => {
  const session = await db
    .selectFrom('app.session')
    .innerJoin('app.user', 'app.user.id', 'app.session.user_id')
    .select((eb) => [
      'app.session.id',
      'app.session.user_id',
      'app.session.passcode_hash',
      'app.session.unlock_proof_hash',
      'app.session.last_used_at',
      'app.session.unlock_proof_used_at',
      'app.user.deletion_due_at',
      eb
        .exists(
          eb
            .selectFrom('app.password_credential')
            .select('user_id')
            .whereRef('app.password_credential.user_id', '=', 'app.user.id')
            .where('app.password_credential.must_change', '=', true),
        )
        .as('must_change_password'),
    ])
    .where('app.session.token_hash', '=', hashSecret(token))
    .where('app.session.revoked_at', 'is', null)
    .where('app.user.deleted_at', 'is', null)
    .executeTakeFirst()

  if (!session) return null

  const now = Date.now()
  const hasPasscode = session.passcode_hash !== null
  const isUnlocked =
    !hasPasscode ||
    (unlockProof !== null &&
      session.unlock_proof_hash === hashSecret(unlockProof) &&
      session.unlock_proof_used_at !== null &&
      now - session.unlock_proof_used_at.getTime() < UNLOCK_LASTS_MS)
  if (!isUnlocked && !allowLocked) throw new SessionLockedError()

  // Writing on every request would add a row update to each one, so the times are kept to the nearest minute. The
  // proof's is written only once it has passed, so a wrong one never keeps another alive
  const isLastUsedStale = now - session.last_used_at.getTime() > LAST_USED_PRECISION_MS
  const isProofUseStale =
    hasPasscode && isUnlocked && now - (session.unlock_proof_used_at?.getTime() ?? 0) > LAST_USED_PRECISION_MS
  if (isLastUsedStale || isProofUseStale) {
    await db
      .updateTable('app.session')
      .set({
        last_used_at: new Date(now),
        ...(isProofUseStale ? { unlock_proof_used_at: new Date(now) } : {}),
      })
      .where('id', '=', session.id)
      .execute()
  }

  return {
    id: session.id,
    userId: session.user_id,
    hasPasscode,
    isLocked: !isUnlocked,
    pendingStep: pendingStepOf(session),
  }
}

export default findSessionByToken

/**
 * What they must do before anything else: keep an account they asked to delete, or choose their own password in place
 * of a sign-in slip's. The apps show only that screen, and requireSession refuses the rest, so an older app can't skip it.
 */
export type PendingStep = 'keep_account' | 'choose_password'

const pendingStepOf = (session: {
  deletion_due_at: Date | null
  must_change_password: SqlBool
}): PendingStep | null => {
  if (session.deletion_due_at) return 'keep_account'
  return session.must_change_password ? 'choose_password' : null
}
