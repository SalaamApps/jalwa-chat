import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

/**
 * How to bring an upload from one schema version to the next, by the version it comes from. A version with no entry
 * needs no change. Each translation takes one entry and returns it in the next version's shape, so an action only ever
 * sees the current shape.
 *
 * @example
 * // Version 2 renamed `body` to `content` on messages
 * [1, (entry) => entry.type === 'message' && entry.data ? { ...entry, data: renameKey(entry.data, 'body', 'content') } : entry]
 */
const TRANSLATIONS = new Map<number, (entry: CrudEntry) => CrudEntry>()

export default TRANSLATIONS
