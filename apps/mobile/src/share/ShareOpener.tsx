import { usePathname, useRouter } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect, useRef } from 'react'

/**
 * Opens the share screen when another app shares something to Jalwa, from inside the signed-in screens, so it waits
 * until an account is open and unlocked, and opens again in another account switched to from it. The share is kept
 * through the app going inactive, as for Face ID, until the share screen uses or drops it.
 */
const ShareOpener = () => {
  const router = useRouter()
  const pathname = usePathname()
  const { isReady, hasShareIntent, shareIntent } = useShareIntentContext()
  // Once for each share, so leaving the screen by a swipe doesn't open it again; this starts again in another account
  const opened = useRef<typeof shareIntent | null>(null)

  useEffect(() => {
    if (!isReady || !hasShareIntent || opened.current === shareIntent || pathname === '/share') return
    opened.current = shareIntent
    // Not push: the share can change twice before the route does, and navigate never stacks a second share screen
    router.navigate('/share')
  }, [isReady, hasShareIntent, shareIntent, pathname, router])

  return null
}

export default ShareOpener
