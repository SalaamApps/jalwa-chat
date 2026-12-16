import { useCallback, useState } from 'react'

import messageOf from './messageOf.ts'

/**
 * Runs a request from a button or form, keeping whether it is running and the sentence it failed with. A failure is
 * shown, not thrown, so the screen stays usable.
 */
const useAction = () => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async <Result>(action: () => Promise<Result>): Promise<Result | undefined> => {
    setBusy(true)
    setError(null)
    try {
      return await action()
    } catch (caught) {
      setError(messageOf(caught))
      return undefined
    } finally {
      setBusy(false)
    }
  }, [])

  return { run, busy, error }
}

export default useAction
