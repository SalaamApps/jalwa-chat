// Limits the backend and the app both enforce. Keep each limit in this one file.

export const MESSAGE_CONTENT_MAX_LENGTH = 10_000

export const FILE_MAX_BYTES = 100 * 1024 * 1024 // 100 MB
export const ATTACHMENTS_PER_MESSAGE_MAX = 10
