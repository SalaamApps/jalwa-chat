import type { AttachmentKind } from '@jalwa/shared/messages'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Every file on a room's messages, thread replies' too, in each message's order, with who sent it
const selectRoomAttachments = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('attachment')
    .leftJoin('message', 'message.id', 'attachment.message_id')
    .selectAll('attachment')
    .select('message.author_user_id')
    .where('attachment.room_id', '=', roomId)
    .orderBy('attachment.position')
    .$narrowType<{ message_id: NotNull; stored_file_id: NotNull; kind: AttachmentKind; name: NotNull }>()

export type AttachmentRow = InferResult<ReturnType<typeof selectRoomAttachments>>[number]

export default selectRoomAttachments
