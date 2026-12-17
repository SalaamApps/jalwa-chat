import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The voice notes in a room that replied to the person and that they haven't played yet
const selectUnheardVoiceNotes = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('unheard_voice_note')
    .select('message_id')
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull }>()

export default selectUnheardVoiceNotes
