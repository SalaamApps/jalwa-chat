import { usePathname, useRouter } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect } from 'react'

/**
 * Opens the share screen when another app shares something to Jalwa, from inside the signed-in screens, so it waits
 * until an account is open and unlocked, and opens again in another account switched to from it.
 */
const ShareOpener = () => {
  const router = useRouter()
  const pathname = usePathname()
  const { isReady, hasShareIntent } = useShareIntentContext()

  useEffect(() => {
    if (isReady && hasShareIntent && pathname !== '/share') router.push('/share')
  }, [isReady, hasShareIntent, pathname, router])

  return null
}

export default ShareOpener
