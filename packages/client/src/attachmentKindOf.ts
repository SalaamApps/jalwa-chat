import { AttachmentKind } from '@jalwa/shared/messages'

// How a file shows in a message, from its content type: an image, video or voice note plays inline, anything else is a file
const attachmentKindOf = (contentType: string): AttachmentKind => {
  if (contentType.startsWith('image/')) return AttachmentKind.image
  if (contentType.startsWith('video/')) return AttachmentKind.video
  if (contentType.startsWith('audio/')) return AttachmentKind.audio
  return AttachmentKind.file
}

export default attachmentKindOf
