import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import normaliseWord from './normaliseWord.ts'

// The organisation's blocked words, ready for censorText
const loadBlockedWords = async (db: DatabaseExecutor, organisationId: string): Promise<ReadonlySet<string>> => {
  const list = await db
    .selectFrom('app.blocked_word_list')
    .select('words')
    .where('organisation_id', '=', organisationId)
    .executeTakeFirst()

  return new Set((list?.words ?? []).map(normaliseWord))
}

export default loadBlockedWords
