import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import normaliseWord from './normaliseWord.ts'

type SetBlockedWords = {
  organisationId: string
  words: string[]
}

/**
 * Replaces the organisation's blocked words. Messages already sent are not checked again. The audit log records how
 * many words there are, never the words.
 */
const setBlockedWords = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, words }: SetBlockedWords,
) => {
  assertCan(actor, 'blocked_word.manage', { type: 'organisation', organisationId })

  const uniqueWords = [...new Set(words.map((word) => normaliseWord(word.trim())).filter(Boolean))].toSorted()

  await trx
    .insertInto('app.blocked_word_list')
    .values({ organisation_id: organisationId, words: uniqueWords, updated_by_user_id: actor.userId })
    .onConflict((conflict) =>
      conflict
        .column('organisation_id')
        .doUpdateSet({ words: uniqueWords, updated_by_user_id: actor.userId, updated_at: new Date() }),
    )
    .execute()

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'blocked_word.update',
    subjectType: 'organisation',
    subjectId: organisationId,
    details: { count: uniqueWords.length },
  })

  return uniqueWords
}

export default setBlockedWords
