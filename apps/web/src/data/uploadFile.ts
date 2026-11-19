import request from '../api/request.ts'

type FileUpload = { fileId: string; uploadUrl: string }

/**
 * Stores a file the way the app does: the backend gives a signed URL, and the file goes straight to storage. Resolves
 * to the stored file's id, for an attachment row.
 */
const uploadFile = async (organisationId: string, file: File): Promise<string> => {
  const contentType = file.type || 'application/octet-stream'
  const { fileId, uploadUrl } = await request<FileUpload>('/files', {
    method: 'POST',
    body: { organisationId, contentType, sizeBytes: file.size },
  })

  // Through the dev server, since storage sends no CORS headers
  const { pathname, search } = new URL(uploadUrl)
  const response = await fetch(`/storage${pathname}${search}`, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
  })
  if (!response.ok) throw new Error(`Could not upload ${file.name} (${response.status}).`)

  return fileId
}

export default uploadFile
