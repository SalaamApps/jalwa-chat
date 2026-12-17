import attachmentKindOf from '@jalwa/client/attachmentKindOf'
import type { Database } from '@jalwa/client/schema'
import postMessage from '@jalwa/client/writes/postMessage'
import { AttachmentKind } from '@jalwa/shared/messages'
import { File } from 'expo-file-system'
import { Image } from 'expo-image'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import type { Kysely } from 'kysely'
import { v4 as uuidv4 } from 'uuid'

import { pendingDirectoryOf } from './files.ts'
import pickedProblemOf from '@jalwa/client/pickedProblemOf'
import { isShownImage, type PickedFile, shrunkSizeOf } from './pickedFiles.ts'

type SendFiles = {
  roomId: string
  workspaceId: string
  organisationId: string
  userId: string
  caption: string
  threadId?: string | null
  threadUserId?: string | null
  // The message it answers, as a voice note recorded while quoting one does
  replyToMessageId?: string | null
  files: PickedFile[]
  // Photos at full size rather than 1600 px on the long side
  isHd: boolean
}

// Why files can't be sent, in words for the person
export class FileProblemError extends Error {}

const withExtension = (name: string, extension: string) => `${name.replace(/\.[^.]+$/, '')}.${extension}`

/**
 * A photo as it is sent: a JPEG, so every phone and browser shows it, at most 1600 px on its long side unless HD. A
 * GIF stays as it is, to keep moving.
 */
const preparePhoto = async (picked: PickedFile, isHd: boolean): Promise<PickedFile> => {
  if (picked.contentType === 'image/gif') return picked
  const context = ImageManipulator.manipulate(picked.uri)
  const size = isHd || !picked.width || !picked.height ? null : shrunkSizeOf(picked.width, picked.height)
  if (size) context.resize(size)
  const image = await context.renderAsync()
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: isHd ? 0.92 : 0.8 })
  return {
    ...picked,
    uri: saved.uri,
    width: saved.width,
    height: saved.height,
    contentType: 'image/jpeg',
    name: withExtension(picked.name, 'jpg'),
  }
}

/** How a picked file goes: a photo prepared to show everywhere, or, for any other image, a file as it is. */
const prepare = async (picked: PickedFile, isHd: boolean) => {
  const kind = attachmentKindOf(picked.contentType)
  if (kind !== AttachmentKind.image) return { file: picked, kind }
  if (!isShownImage(picked.contentType)) return { file: picked, kind: AttachmentKind.file }
  try {
    return { file: await preparePhoto(picked, isHd), kind }
  } catch (error) {
    console.warn('[FILES] Could not prepare the photo, so it goes as a file', error)
    return { file: picked, kind: AttachmentKind.file }
  }
}

/**
 * Sends photos, videos and files as one message, with the caption as its text. Each is prepared, copied where it
 * waits to upload, and given a ThumbHash if it's a photo; then the message and its attachments are written. The files
 * go to storage after, even if the phone is offline now (useFileUploads). Throws FileProblemError when they can't go,
 * leaving nothing behind.
 */
const sendFiles = async (db: Kysely<Database>, input: SendFiles) => {
  const directory = pendingDirectoryOf(input.userId)
  directory.create({ intermediates: true, idempotent: true })
  const copies: File[] = []
  const attachments = []

  try {
    for (const picked of input.files) {
      const { file, kind } = await prepare(picked, input.isHd)
      const storedFileId = uuidv4()
      const copy = new File(directory, storedFileId)
      await new File(file.uri).copy(copy)
      copies.push(copy)
      // The picker may not have known the size, so it's checked again on the copy
      const problem = pickedProblemOf([{ name: file.name, sizeBytes: copy.size }])
      if (problem) throw new FileProblemError(problem)
      // shortcut: videos go without a ThumbHash, so their tile is plain until they load; add one from a frame if missed
      const thumbhash = kind === AttachmentKind.image ? await Image.generateThumbhashAsync(file.uri) : null
      // The sender sees their photo at once, from the cache the room's images read, without downloading it
      if (kind === AttachmentKind.image) await Image.writeToCacheAsync(file.uri, storedFileId)
      attachments.push({
        storedFileId,
        kind,
        name: file.name,
        contentType: file.contentType,
        sizeBytes: copy.size,
        width: file.width ?? null,
        height: file.height ?? null,
        durationMs: file.durationMs ?? null,
        thumbhash,
        waveform: file.waveform ?? null,
      })
    }

    const now = new Date().toISOString()
    await db
      .insertInto('pending_file')
      .values(
        attachments.map((attachment) => ({
          id: attachment.storedFileId,
          organisation_id: input.organisationId,
          name: attachment.name,
          content_type: attachment.contentType,
          size_bytes: attachment.sizeBytes,
          created_at: now,
        })),
      )
      .execute()
    try {
      await postMessage(db, {
        roomId: input.roomId,
        workspaceId: input.workspaceId,
        userId: input.userId,
        content: input.caption,
        threadId: input.threadId,
        threadUserId: input.threadUserId,
        replyToMessageId: input.replyToMessageId,
        attachments,
      })
    } catch (error) {
      await db
        .deleteFrom('pending_file')
        .where(
          'id',
          'in',
          attachments.map((attachment) => attachment.storedFileId),
        )
        .execute()
      throw error
    }
  } catch (error) {
    for (const copy of copies) if (copy.exists) copy.delete()
    throw error
  }
}

export default sendFiles
