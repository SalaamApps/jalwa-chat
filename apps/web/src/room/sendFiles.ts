import attachmentKindOf from '@jalwa/client/attachmentKindOf'
import postMessage from '@jalwa/client/writes/postMessage'
import type useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { AttachmentKind } from '@jalwa/shared/messages'

import uploadFile from '../data/uploadFile.ts'

type SendFiles = {
  roomId: string
  workspaceId: string
  organisationId: string
  userId: string
  content: string
  replyToMessageId: string | null
  threadId: string | null
  threadUserId: string | null
  files: { file: File; durationMs?: number; waveform?: number[] }[]
}

// A photo's width and height, for the album to keep its shape before it loads; none for one the browser can't read
const sizeOf = async (file: File) => {
  try {
    const bitmap = await createImageBitmap(file)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    return { width: null, height: null }
  }
}

/**
 * Uploads files to storage, then writes their message on the device, which PowerSync sends on. Unlike the phone, the
 * web waits for the uploads first, as a closed tab would lose files still waiting.
 */
const sendFiles = async (
  db: ReturnType<typeof useClientDatabase>,
  { files, organisationId, ...message }: SendFiles,
) => {
  const attachments = await Promise.all(
    files.map(async ({ file, durationMs, waveform }) => {
      const contentType = file.type || 'application/octet-stream'
      const kind = attachmentKindOf(contentType)
      const [storedFileId, size] = await Promise.all([
        uploadFile(organisationId, file),
        kind === AttachmentKind.image ? sizeOf(file) : { width: null, height: null },
      ])
      return {
        storedFileId,
        kind,
        name: file.name,
        contentType,
        sizeBytes: file.size,
        ...size,
        durationMs: durationMs ?? null,
        waveform: waveform ?? null,
      }
    }),
  )
  await postMessage(db, { ...message, attachments })
}

export default sendFiles
