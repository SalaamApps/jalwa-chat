import { APP_LINK_PATHS, messageOfLink } from '@jalwa/shared/appLinks'
import { slipOfLink } from '@jalwa/shared/signInSlips'
import { getShareExtensionKey } from 'expo-share-intent'

import { holdSlip } from '../auth/heldSlip.ts'

/**
 * The links the system opens the app with. One from the share extension carries what was shared, which
 * `ShareIntentProvider` reads, so the app opens at its rooms and `ShareOpener` takes it from there. A sign-in slip's
 * link fills the sign-in form, on Welcome or as Add an account, with what's after its #. A message's link opens its
 * room at it, and an invite's opens the app, where the invite waits once signed in with its address. These come on the
 * app's `jalwa://` scheme, or as universal links on the hosted service's address.
 */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => {
  if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/'

  // Add an account opens, or, signed out, the sign-in screen, as the route is only for someone signed in
  const slip = slipOfLink(path)
  if (slip) {
    holdSlip(slip)
    return '/add-account'
  }

  const message = messageOfLink(path)
  if (message) return `/room/${message.roomId}?messageId=${message.messageId}`
  if (new RegExp(`(^|/)${APP_LINK_PATHS.invite}/?$`).test(path.split(/[?#]/)[0] ?? '')) return '/'
  return path
}
