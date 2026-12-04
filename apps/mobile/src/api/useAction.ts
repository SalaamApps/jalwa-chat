import { useCallback, useEffect, useRef, useState } from 'react'

import ApiError from './ApiError.ts'
import waitText from './waitText.ts'

const TICK_MS = 1000

/**
 * Runs a request for a button: busy while it runs, then the error to show under it. A refusal for too many tries
 * counts down until it may be tried again. One at a time: a second tap while the first still runs does nothing.
 */
const useAction = () => {
  const [busy, setBusy] = useState(false)
  // Set at once, as a quick second tap lands before the screen draws itself busy
  const isRunning = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [retryAt, setRetryAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (retryAt === null) return

    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= retryAt) setRetryAt(null)
    }, TICK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [retryAt])

  const run = useCallback(async (action: () => Promise<void>) => {
    if (isRunning.current) return
    isRunning.current = true
    setBusy(true)
    setError(null)
    setRetryAt(null)
    try {
      await action()
    } catch (caught) {
      if (caught instanceof ApiError && caught.retryAfterSeconds !== null) {
        setNow(Date.now())
        setRetryAt(Date.now() + caught.retryAfterSeconds * 1000)
      } else {
        setError(caught instanceof Error ? caught.message : 'Something went wrong. Try again.')
      }
    } finally {
      isRunning.current = false
      setBusy(false)
    }
  }, [])

  // A problem found before any request, such as an empty field
  const fail = useCallback((message: string) => {
    setError(message)
  }, [])

  const secondsLeft = retryAt === null ? 0 : Math.ceil((retryAt - now) / 1000)
  const message = secondsLeft > 0 ? `Too many tries. Try again in ${waitText(secondsLeft)}.` : error

  return { run, fail, busy, error: message, waiting: secondsLeft > 0 }
}

export default useAction
