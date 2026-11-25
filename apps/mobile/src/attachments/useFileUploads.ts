import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useQuery } from '@powersync/react'
import { File, UploadType } from 'expo-file-system'
import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { keepUploadedFile, pendingDirectoryOf } from './files.ts'
import { isPassingFailure } from './pickedFiles.ts'
import ApiError from '../api/ApiError.ts'
import { useSession } from '../auth/SessionContext.tsx'

const RETRY_MS = 30_000

/**
 * Sends the files messages on this phone attach to storage, one at a time, oldest first: a signed URL from the
 * backend, then the bytes straight to storage. A message's attachment rows wait in the upload queue until their file
 * is there. Runs while signed in; tries again after a failure, when a file is added, and when the app comes back.
 */
const useFileUploads = () => {
  const db = useClientDatabase()
  const { session, request } = useSession()
  const userId = session?.userId ?? ''
  const { data } = useQuery(db.selectFrom('pending_file').select((eb) => eb.fn.countAll<number>().as('count')))
  const waiting = data[0]?.count ?? 0
  const busy = useRef(false)
  const again = useRef(false)
  // Read through a function, as the loop sets it false before files added meanwhile set it again
  const isAskedAgain = () => again.current
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null)

  const drain = useCallback(async () => {
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    try {
      do {
        again.current = false
        const rows = await db.selectFrom('pending_file').selectAll().orderBy('created_at').execute()
        for (const row of rows) {
          const file = new File(pendingDirectoryOf(userId), row.id)
          try {
            if (!file.exists) console.error('[FILES] A file waiting to upload is missing', row.id)
            if (file.exists) {
              const contentType = row.content_type ?? 'application/octet-stream'
              const { uploadUrl } = await request<{ uploadUrl: string }>('/files', {
                method: 'POST',
                body: {
                  fileId: row.id,
                  organisationId: row.organisation_id,
                  contentType,
                  sizeBytes: row.size_bytes,
                },
              })
              const result = await file.upload(uploadUrl, {
                httpMethod: 'PUT',
                uploadType: UploadType.BINARY_CONTENT,
                headers: { 'Content-Type': contentType },
              })
              if (result.status >= 300) {
                throw new ApiError(result.status, 'storage_refused', `Storage answered ${result.status}`)
              }
              await keepUploadedFile(file, row.id, row.name ?? 'file')
            }
          } catch (error) {
            if (isPassingFailure(error)) throw error
            // The backend won't take it, so its message is refused in time and shows as not sent.
            // shortcut: until then the person's later writes wait behind it; tell the backend a file was given up if seen
            console.error('[FILES] Gave up on a file', error)
            if (file.exists) file.delete()
          }
          await db.deleteFrom('pending_file').where('id', '=', row.id).execute()
        }
      } while (isAskedAgain())
    } catch (error) {
      console.warn('[FILES] Will try the upload again', error)
      if (retry.current) clearTimeout(retry.current)
      retry.current = setTimeout(() => void drain(), RETRY_MS)
    } finally {
      busy.current = false
    }
  }, [db, request, userId])

  useEffect(() => {
    if (waiting > 0) void drain()
  }, [waiting, drain])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void drain()
    })
    return () => {
      subscription.remove()
      if (retry.current) clearTimeout(retry.current)
    }
  }, [drain])
}

// Mounted once inside the account's database, so its files keep going up whatever screen is open
export const FileUploads = () => {
  useFileUploads()
  return null
}

export default useFileUploads
