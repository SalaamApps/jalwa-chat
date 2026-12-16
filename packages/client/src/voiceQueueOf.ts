import { AttachmentKind } from '@jalwa/shared/messages'

/**
 * The voice notes that play after one, as WhatsApp does: those in the room's later messages, in order, leaving out
 * deleted messages, whose attachments stay on the device until they sync away.
 */
const voiceQueueOf = <Attachment extends { kind: string | null }>(
  messages: { id: string; deleted_at: string | null }[],
  attachmentsByMessage: Map<string, Attachment[]>,
  afterMessageId: string,
) =>
  messages
    .slice(messages.findIndex((message) => message.id === afterMessageId) + 1)
    .filter((message) => !message.deleted_at)
    .flatMap((message) =>
      (attachmentsByMessage.get(message.id) ?? []).filter((attachment) => attachment.kind === AttachmentKind.audio),
    )

export default voiceQueueOf
