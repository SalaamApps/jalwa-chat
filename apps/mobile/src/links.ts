import { APP_LINK_PATHS, channelOfTestUpdateLink, messageOfLink } from '@jalwa/shared/appLinks'
import { type SignInSlip, slipOfLink } from '@jalwa/shared/signInSlips'

// Where links to Jalwa point: the hosted service's address, for universal links that open the app or the web, or the
// app's own scheme when none is set, as on a development build or a server of its own
export const LINK_URL = process.env.EXPO_PUBLIC_LINK_URL ?? 'jalwa://'

const INVITE_LINK = new RegExp(`^(?:jalwa://|https://[^/]+/|/)${APP_LINK_PATHS.invite}/?(?:[?#].*)?$`)

// The scheme and host of an https address, read by hand, as React Native's URL can't give an origin
const originOf = (url: string) => /^https:\/\/[^/?#]+/.exec(url)?.[0] ?? null

// Only the app's scheme and the service's own address are trusted to fill a sign-in, not any web page's link
const isOwnLink = (link: string, linkUrl: string) => {
  const origin = originOf(linkUrl)
  return link.startsWith('jalwa://') || link.startsWith('/') || (origin !== null && link.startsWith(`${origin}/`))
}

export type LinkTarget = { slip: SignInSlip } | { path: string }

/**
 * Where a link the app is opened with goes: a sign-in slip, to fill the sign-in form; a message, to its room; an
 * invite, to the app's start; a test update, to the screen offering it; anything else, to its own route. Pure, so it is tested without the router.
 */
export const linkTargetOf = (link: string, linkUrl = LINK_URL): LinkTarget => {
  const slip = isOwnLink(link, linkUrl) ? slipOfLink(link) : null
  if (slip) return { slip }

  const message = messageOfLink(link)
  if (message) return { path: `/room/${message.roomId}?messageId=${message.messageId}` }
  if (INVITE_LINK.test(link)) return { path: '/' }
  const channel = channelOfTestUpdateLink(link)
  if (channel) return { path: `/test-update?channel=${channel}` }
  return { path: link }
}

// A slip in a scanned QR, only from a link the app trusts
export const slipOfScanned = (data: string, linkUrl = LINK_URL) => (isOwnLink(data, linkUrl) ? slipOfLink(data) : null)
