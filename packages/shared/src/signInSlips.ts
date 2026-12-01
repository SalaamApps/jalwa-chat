import qrcode from 'qrcode-generator'

import { APP_LINK_PATHS, appLinkOf } from './appLinks.ts'

// A managed account's sign-in, as printed on its slip
export type SignInSlip = { organisation: string; username: string; password: string }

const SLIP_PATH = APP_LINK_PATHS.addAccount
// The path alone, not one that merely ends in it, such as /xadd-account
const SLIP_PATH_PATTERN = new RegExp(`(^|/)${SLIP_PATH}/?$`)

/**
 * The link a slip's QR holds: `<base>add-account#o=…&u=…&p=…`, where the base is the hosted service's address for a
 * universal link, or the app's own `jalwa://` scheme. The details sit after `#`, which browsers never send to a
 * server, so they stay out of logs if the link opens in a browser. The QR is as secret as the printed password.
 */
export const slipLinkOf = (slip: SignInSlip, base = 'jalwa://'): string => {
  const details = [
    `o=${encodeURIComponent(slip.organisation)}`,
    `u=${encodeURIComponent(slip.username)}`,
    `p=${encodeURIComponent(slip.password)}`,
  ]
  return `${appLinkOf(base, SLIP_PATH)}#${details.join('&')}`
}

// A detail as typed, or nothing when it's mangled, such as a stray %
const decodeOrEmpty = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

// The slip a link holds, or null for any other link or one missing a detail
export const slipOfLink = (link: string): SignInSlip | null => {
  const hashAt = link.indexOf('#')
  if (hashAt === -1 || !SLIP_PATH_PATTERN.test(link.slice(0, hashAt))) return null

  // Read by hand, as React Native's URLSearchParams can't parse a string
  const details = new Map(
    link
      .slice(hashAt + 1)
      .split('&')
      .map((pair) => {
        const [key = '', value = ''] = pair.split('=')
        return [key, decodeOrEmpty(value)] as const
      }),
  )
  const organisation = details.get('o')?.trim()
  const username = details.get('u')?.trim()
  const password = details.get('p')
  if (!organisation || !username || !password) return null
  return { organisation, username, password }
}

/** A QR code's squares for some text, row by row, true for dark, for drawing as views on the phone or SVG on the web. */
export const qrModulesOf = (text: string): boolean[][] => {
  // Medium error correction, so a slip still scans when a little creased or smudged
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => qr.isDark(row, column)))
}
