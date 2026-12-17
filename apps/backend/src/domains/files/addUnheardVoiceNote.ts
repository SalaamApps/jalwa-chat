import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { AttachmentKind } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * Keeps a voice note that replies to someone waiting for them until they play it, so their room list shows the @ even
 * once the room is read. Nothing waits for its own author, or for someone no longer in the room. Only the message's
 * first audio file adds it, so a second arriving after they played the first doesn't bring it back.
 */
const addUnheardVoiceNote = async (
  trx: Transaction<Database>,
  { messageId, attachmentId, authorUserId }: { messageId: string; attachmentId: string; authorUserId: string },
) => {
  const repliedTo = await trx
    .selectFrom('sync.message as note')
    .innerJoin('sync.message as replied', (join) =>
      join.onRef('replied.id', '=', 'note.reply_to_message_id').onRef('replied.room_id', '=', 'note.room_id'),
    )
    .innerJoin('sync.room_member as member', (join) =>
      join
        .onRef('member.user_id', '=', 'replied.author_user_id')
        .onRef('member.room_id', '=', 'note.room_id')
        .on('member.left_at', 'is', null),
    )
    .select(['replied.author_user_id', 'note.room_id'])
    .where('note.id', '=', messageId)
    .where('replied.author_user_id', '!=', authorUserId)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('sync.attachment')
            .select('id')
            .where('message_id', '=', messageId)
            .where('kind', '=', AttachmentKind.audio)
            .where('id', '!=', attachmentId),
        ),
      ),
    )
    .executeTakeFirst()
  if (!repliedTo) return

  await trx
    .insertInto('sync.unheard_voice_note')
    .values({
      id: makeKeyedId('unheard_voice_note', repliedTo.author_user_id, messageId),
      user_id: repliedTo.author_user_id,
      message_id: messageId,
      room_id: repliedTo.room_id,
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute()
}

export default addUnheardVoiceNote
