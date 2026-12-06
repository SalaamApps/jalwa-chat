import type { FileStorage } from '../../infra/storage/FileStorage.ts'
import getUpdateFileKey from './getUpdateFileKey.ts'

// An update has a few hundred files at most, checked a few at a time
const STORAGE_CHECKS_AT_ONCE = 10

export type UpdateFile = {
  sha256: string
  contentType: string
  sizeBytes: number
}

/**
 * Upload URLs for the files of an update that storage does not have yet. A file already stored with the same size is
 * skipped, so publishing again after a failure only sends what is missing.
 */
const requestUpdateFileUploads = async (storage: FileStorage, files: UpdateFile[]) => {
  const uploads: { sha256: string; url: string }[] = []

  for (let start = 0; start < files.length; start += STORAGE_CHECKS_AT_ONCE) {
    const chunk = files.slice(start, start + STORAGE_CHECKS_AT_ONCE)
    const urls = await Promise.all(
      chunk.map(async ({ sha256, contentType, sizeBytes }) => {
        const key = getUpdateFileKey(sha256)
        if ((await storage.findObjectSize(key)) === sizeBytes) return null
        return { sha256, url: await storage.createUploadUrl(key, { contentType, sizeBytes }) }
      }),
    )
    uploads.push(...urls.filter((upload) => upload !== null))
  }

  return uploads
}

export default requestUpdateFileUploads
