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

// The photos every phone and browser can show; any other image goes as a file
const SHOWN_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/heic', 'image/heif', 'image/webp'])

export const isShownImage = (contentType: string) => SHOWN_IMAGE_TYPES.has(contentType.toLowerCase())

/**
 * Whether a failed upload is worth trying again: offline, too many at once, or the server's or storage's own error.
 * Any other refusal stays, so the file is given up, and its message is refused in time and shows as not sent.
 */
export const isPassingFailure = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500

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
