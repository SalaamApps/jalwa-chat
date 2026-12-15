import attachmentKindOf from '@jalwa/client/attachmentKindOf'
import { AttachmentKind } from '@jalwa/shared/messages'

import type { PickedFile } from '../attachments/pickedFiles.ts'

// Kept in step with Composer's Quote, which can't be imported here without a cycle through the composer's screens
export type DraftQuote = { messageId: string; authorName: string; authorColor: string; text: string }

// Photos and files picked to send, with the send screen's caption and HD
export type FilesDraft = { files: PickedFile[]; caption: string; isHd: boolean }

// A voice note waiting in a draft: its file's name in the account's voice folder, never its whole path, which iOS can
// move when the app updates; and its length and waveform once known. Both are null while it records, and for one cut
// off, such as by a dead battery, until the app works them out again
export type VoiceDraft = { fileName: string; durationMs: number | null; waveform: number[] | null }

/** Which draft a composer keeps: the room's, or a thread's, kept apart so the room list never shows a thread's. */
export const draftKeyOf = (
  roomId: string,
  { threadId = null, threadUserId = null }: { threadId?: string | null; threadUserId?: string | null } = {},
): string => {
  if (!threadId) return roomId
  return threadUserId ? `${roomId}/${threadId}/${threadUserId}` : `${roomId}/${threadId}`
}

const parsed = (json: string | null): Record<string, unknown> | null => {
  if (!json) return null
  try {
    const value: unknown = JSON.parse(json)
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const isNumberList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'number')

const isPickedFile = (value: unknown): value is PickedFile => {
  if (typeof value !== 'object' || value === null) return false
  const file = value as Record<string, unknown>
  return (
    typeof file.uri === 'string' &&
    typeof file.name === 'string' &&
    typeof file.contentType === 'string' &&
    (file.sizeBytes === null || typeof file.sizeBytes === 'number')
  )
}

/** A draft's quote, or null for none, or for JSON this version of the app can't read. */
export const quoteOf = (json: string | null): DraftQuote | null => {
  const value = parsed(json)
  if (!value) return null
  const { messageId, authorName, authorColor, text } = value
  if (typeof messageId !== 'string' || typeof authorName !== 'string') return null
  if (typeof authorColor !== 'string' || typeof text !== 'string') return null
  return { messageId, authorName, authorColor, text }
}

/** A draft's picked files, caption and HD, or null for none. */
export const filesDraftOf = (json: string | null): FilesDraft | null => {
  const value = parsed(json)
  if (!value || !Array.isArray(value.files)) return null
  const files = value.files.filter(isPickedFile)
  if (files.length === 0) return null
  return { files, caption: typeof value.caption === 'string' ? value.caption : '', isHd: value.isHd === true }
}

/** A draft's voice note, or null for none. */
export const voiceDraftOf = (json: string | null): VoiceDraft | null => {
  const value = parsed(json)
  if (!value || typeof value.fileName !== 'string' || !value.fileName) return null
  return {
    fileName: value.fileName,
    durationMs: typeof value.durationMs === 'number' ? value.durationMs : null,
    waveform: isNumberList(value.waveform) ? value.waveform : null,
  }
}

const kindWordOf = (file: PickedFile) => {
  const kind = attachmentKindOf(file.contentType)
  if (kind === AttachmentKind.image) return 'Photo'
  if (kind === AttachmentKind.video) return 'Video'
  return 'File'
}

/** Picked photos and files in a few words: "Photo", "File", "3 photos and files". */
export const pickedLabelOf = (files: PickedFile[]) => {
  const [only] = files
  if (only && files.length === 1) return kindWordOf(only)
  return `${files.length} photos and files`
}

/** What the room list shows after "Draft:", or null when the room has no draft to show. A quote alone shows nothing. */
export const draftPreviewOf = ({
  content,
  files,
  voice,
}: {
  content: string | null
  files: string | null
  voice: string | null
}): string | null => {
  if (content?.trim()) return content
  if (voiceDraftOf(voice)) return 'Voice note'
  const picked = filesDraftOf(files)
  if (!picked) return null
  if (picked.caption.trim()) return picked.caption
  return pickedLabelOf(picked.files)
}
