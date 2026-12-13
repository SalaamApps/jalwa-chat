import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'

// One line of a message, with no files, poll or task looked up, for a quote, as on the phone
const lineOf = (message: MessageRow, nameOf: (userId: string) => string) =>
  message.deleted_at
    ? 'This message was deleted'
    : messagePreviewOf(
        {
          content: message.content,
          attachmentKind: null,
          attachmentCount: 0,
          attachmentName: null,
          attachmentDurationMs: null,
          pollQuestion: null,
          hasTask: false,
        },
        nameOf,
      ) || 'A message'

export default lineOf
