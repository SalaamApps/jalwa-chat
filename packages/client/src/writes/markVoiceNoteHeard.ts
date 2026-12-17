import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Playing a voice note that replied to the person stops it waiting for them, here and, once uploaded, everywhere
const markVoiceNoteHeard = async (
  db: Kysely<Database>,
  { messageId, userId }: { messageId: string; userId: string },
) => {
  await db
    .deleteFrom('unheard_voice_note')
    .where('id', '=', makeKeyedId('unheard_voice_note', userId, messageId))
    .execute()
}

export default markVoiceNoteHeard
