import { useCallback, useEffect, useState } from 'react'

import request from '../api/request.ts'

/**
 * Reads from the backend for data that never syncs, such as an admin's member list. `reload` reads again after a
 * change. A response for an older path is dropped, so switching workspaces never shows the last one's data.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the response it expects
const useRequest = <Result = unknown>(path: string) => {
  const [data, setData] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let isCurrent = true
    request<Result>(path).then(
      (result) => {
        if (!isCurrent) return
        setData(result)
        setError(null)
      },
      (caught: unknown) => {
        if (isCurrent) setError(caught instanceof Error ? caught.message : 'Something went wrong.')
      },
    )
    return () => {
      isCurrent = false
    }
  }, [path, version])

  const reload = useCallback(() => {
    setVersion((current) => current + 1)
  }, [])

  return { data, error, reload }
}

export default useRequest
