import { ATTACHMENTS_PER_MESSAGE_MAX, FILE_MAX_BYTES } from '@jalwa/shared/limits'

import ApiError from '../api/ApiError.ts'

/** A photo, video or file chosen to send, from the library, the camera or Files, before it is prepared. */
export type PickedFile = {
  uri: string
  name: string
  contentType: string
  sizeBytes: number | null
  width?: number | null
  height?: number | null
  durationMs?: number | null
  // A voice note's peaks, from the recorder
  waveform?: number[] | null
}

// The long side a photo shrinks to unless sent in HD
export const PHOTO_MAX_PX = 1600

/** A photo's size once its long side is at most `max`, keeping its shape; null when it is already that small. */
export const shrunkSizeOf = (width: number, height: number, max = PHOTO_MAX_PX) => {
  const longest = Math.max(width, height)
  if (longest <= max) return null
  const scale = max / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * What stops these files going in one message, in words, or null: too many, one too big, or an empty one. A size not
 * known yet passes here, and is checked again once the file is copied.
 */
export const pickedProblemOf = (files: { name: string; sizeBytes: number | null }[]) => {
  if (files.length > ATTACHMENTS_PER_MESSAGE_MAX) {
    return `A message can hold up to ${ATTACHMENTS_PER_MESSAGE_MAX} photos or files.`
  }
  const tooBig = files.find((file) => (file.sizeBytes ?? 0) > FILE_MAX_BYTES)
  if (tooBig) return `${tooBig.name} is over ${FILE_MAX_BYTES / 1024 / 1024} MB, the most Jalwa sends.`
  const empty = files.find((file) => file.sizeBytes === 0)
  if (empty) return `${empty.name} is empty.`
  return null
}

// The photos every phone and browser can show; any other image goes as a file
const SHOWN_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/heic', 'image/heif', 'image/webp'])

export const isShownImage = (contentType: string) => SHOWN_IMAGE_TYPES.has(contentType.toLowerCase())

/**
 * Whether a failed upload is worth trying again: offline, too many at once, or the server's or storage's own error.
 * Any other refusal stays, so the file is given up, and its message is refused in time and shows as not sent.
 */
export const isPassingFailure = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500

/** A size in bytes as people read it: "820 KB", "4.2 MB". */
export const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** A video's or voice note's length as "0:42" or "1:05:09". */
export const formatDuration = (durationMs: number) => {
  const seconds = Math.round(durationMs / 1000)
  const clock = `${Math.floor(seconds / 60) % 60}:${String(seconds % 60).padStart(2, '0')}`
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${clock.padStart(5, '0')}` : clock
}

const TYPES_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
}

/** A file's type from its name, when the library gives none: what a photo or video library holds, else a plain file. */
export const contentTypeOf = (name: string, fallback = 'application/octet-stream') =>
  TYPES_BY_EXTENSION[name.split('.').pop()?.toLowerCase() ?? ''] ?? fallback
