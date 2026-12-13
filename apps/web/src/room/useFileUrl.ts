import { useEffect, useState } from 'react'

import request from '../api/request.ts'

// The backend's links last 5 minutes, so one is reused for a little less
const URL_REUSED_MS = 4 * 60 * 1000 // 4 mins

const urlsByFile = new Map<string, { url: Promise<string>; at: number }>()

/** A signed link to download a stored file, reused while it still works, so a room's photos ask once each. */
export const fileUrlOf = (storedFileId: string) => {
  const cached = urlsByFile.get(storedFileId)
  if (cached && Date.now() - cached.at < URL_REUSED_MS) return cached.url
  const url = request<{ url: string }>(`/files/${storedFileId}/download-url`).then((response) => response.url)
  urlsByFile.set(storedFileId, { url, at: Date.now() })
  // A refused link isn't kept, so the next try asks again
  url.catch(() => {
    if (urlsByFile.get(storedFileId)?.url === url) urlsByFile.delete(storedFileId)
  })
  return url
}

/** Opens a file in a new tab, which downloads it, as the backend's link names it an attachment. */
export const openFile = async (storedFileId: string) => {
  // The tab opens at the click, before the link comes, as Safari blocks one opened after waiting
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  try {
    const url = await fileUrlOf(storedFileId)
    if (tab) tab.location.href = url
  } catch (error) {
    tab?.close()
    throw error
  }
}

// A file just sent isn't on the backend until its message is uploaded, so a refused link is asked for again a few times
const RETRY_DELAYS_MS = [1000, 3000, 8000]

/**
 * A stored file's link, null until it comes, and whether it failed. `retry` asks once more for a fresh one, as for a
 * photo or video whose link ran out while the page stayed open.
 */
const useFileUrl = (storedFileId: string) => {
  const [state, setState] = useState<{ url: string | null; hasFailed: boolean }>({ url: null, hasFailed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let isCurrent = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = (tries: number) => {
      fileUrlOf(storedFileId).then(
        (url) => {
          if (isCurrent) setState({ url, hasFailed: false })
        },
        () => {
          if (!isCurrent) return
          const delay = RETRY_DELAYS_MS[tries]
          if (delay === undefined) {
            setState({ url: null, hasFailed: true })
            return
          }
          timer = setTimeout(() => {
            load(tries + 1)
          }, delay)
        },
      )
    }
    if (attempt > 0) urlsByFile.delete(storedFileId)
    load(0)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [storedFileId, attempt])

  return {
    ...state,
    // Once only, so a file the browser can't show doesn't ask forever
    retry: () => {
      setAttempt((count) => Math.min(count + 1, 1))
    },
  }
}

export default useFileUrl
