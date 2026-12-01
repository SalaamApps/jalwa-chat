import { getShareExtensionKey } from 'expo-share-intent'

import { holdSlip } from '../auth/heldSlip.ts'
import { linkTargetOf } from '../links.ts'

/**
 * The links the system opens the app with. One from the share extension carries what was shared, which
 * `ShareIntentProvider` reads, so the app opens at its rooms and `ShareOpener` takes it from there. The rest go where
 * `linkTargetOf` says: a sign-in slip's link opens Add an account, or, signed out, the sign-in screen, as the route is
 * only for someone signed in, with the slip's details filled in.
 */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => {
  if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/'

  const target = linkTargetOf(path)
  if ('path' in target) return target.path
  holdSlip(target.slip)
  return '/add-account'
}
