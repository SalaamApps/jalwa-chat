import { Image, type ImageSource } from 'expo-image'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

import { type SignedInRequest, useSession } from '../auth/SessionContext.tsx'
import { useDownloadedVersion, useMediaWaitsForWifi } from '../settings/mediaDownloads.ts'

// A download URL lasts 5 minutes; one is kept 4, so none runs out part way through a download
const URL_KEEP_MS = 4 * 60 * 1000
const urls = new Map<string, { url: string; at: number }>()

/** A signed URL to download a file, asked of the backend, or the one asked for in the last few minutes. */
export const fileUrlOf = async (request: SignedInRequest, fileId: string) => {
  const kept = urls.get(fileId)
  if (kept && Date.now() - kept.at < URL_KEEP_MS) return kept.url
  const { url } = await request<{ url: string }>(`/files/${fileId}/download-url`)
  urls.set(fileId, { url, at: Date.now() })
  return url
}

/**
 * Where a photo or video's image comes from: the image cache, under the file's id, when the phone has it, such as one
 * the person sent; else a download URL, cached under the same id, as the URL changes each time. Null until known, or
 * while offline with nothing cached, when the ThumbHash shows instead. With downloads on Wi-Fi only, one not on the
 * phone waits on mobile data until it's opened (`isOpened`).
 */
const useFileSource = (
  fileId: string | null,
  { isOpened = false }: { isOpened?: boolean } = {},
): ImageSource | null => {
  const { request } = useSession()
  const waitsForWifi = useMediaWaitsForWifi() && !isOpened
  const downloaded = useDownloadedVersion()
  const [source, setSource] = useState<{ fileId: string; source: ImageSource } | null>(null)
  // Bumped when the app comes back, so an image that couldn't load offline tries again
  const [attempt, setAttempt] = useState(0)
  const isFound = source?.fileId === fileId

  useEffect(() => {
    if (isFound) return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAttempt((current) => current + 1)
    })
    return () => {
      subscription.remove()
    }
  }, [isFound])

  useEffect(() => {
    if (!fileId) return
    let isCurrent = true
    const find = async () => {
      const path = await Image.getCachePathAsync(fileId)
      const found = path ? { uri: path.startsWith('file://') ? path : `file://${path}` } : null
      if (!found && waitsForWifi) return
      const next = found ?? { uri: await fileUrlOf(request, fileId), cacheKey: fileId }
      if (isCurrent) setSource({ fileId, source: next })
    }
    find().catch((error: unknown) => {
      console.warn('[FILES] Could not find the image', error)
    })
    return () => {
      isCurrent = false
    }
  }, [fileId, request, attempt, waitsForWifi, downloaded])

  return source?.fileId === fileId ? source.source : null
}

export default useFileSource
