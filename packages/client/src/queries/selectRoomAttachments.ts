import type { AttachmentKind } from '@jalwa/shared/messages'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Every file on a room's messages, in each message's order
const selectRoomAttachments = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('attachment')
    .selectAll()
    .where('room_id', '=', roomId)
    .orderBy('position')
    .$narrowType<{ message_id: NotNull; stored_file_id: NotNull; kind: AttachmentKind; name: NotNull }>()

export type AttachmentRow = InferResult<ReturnType<typeof selectRoomAttachments>>[number]

export default selectRoomAttachments
