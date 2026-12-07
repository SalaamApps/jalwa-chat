/**
 * Links that open the app: on the hosted service's address they're universal links, which open the app where it's
 * installed and a page saying so where it isn't; on the app's own `jalwa://` scheme they open the app only. The backend
 * serves the association files and those pages (`apps/backend/src/http/routes/appLinks.ts`), and the app reads them in
 * `apps/mobile/src/app/+native-intent.tsx`. Keep these paths in step with both.
 */
export const APP_LINK_PATHS = {
  addAccount: 'add-account',
  invite: 'invite',
  message: 'message',
  testUpdate: 'test-update',
} as const

// A link to a path in the app, from the hosted service's address or the app's scheme, with or without its slash
export const appLinkOf = (base: string, path: string) => `${base.endsWith('/') ? base : `${base}/`}${path}`

export const messageLinkOf = (base: string, { roomId, messageId }: { roomId: string; messageId: string }) =>
  appLinkOf(base, `${APP_LINK_PATHS.message}/${roomId}/${messageId}`)

const ID = '[0-9a-fA-F-]{36}'
const MESSAGE_LINK = new RegExp(`(?:^|/)${APP_LINK_PATHS.message}/(${ID})/(${ID})/?(?:[?#].*)?$`)

// The room and message a message link names, or null for any other link
export const messageOfLink = (link: string): { roomId: string; messageId: string } | null => {
  const match = MESSAGE_LINK.exec(link)
  if (!match?.[1] || !match[2]) return null
  return { roomId: match[1].toLowerCase(), messageId: match[2].toLowerCase() }
}

// Keep in step with the backend's channel names in apps/backend/src/http/routes/updates.ts
const CHANNEL = '[a-z0-9-]{1,50}'
const TEST_UPDATE_LINK = new RegExp(`(?:^|/)${APP_LINK_PATHS.testUpdate}/(${CHANNEL})/?(?:[?#].*)?$`)

// A link that offers to switch the app to a channel's updates, for trying a change before everyone gets it
export const testUpdateLinkOf = (base: string, channel: string) =>
  appLinkOf(base, `${APP_LINK_PATHS.testUpdate}/${channel}`)

// The channel a test update link names, or null for any other link
export const channelOfTestUpdateLink = (link: string): string | null => TEST_UPDATE_LINK.exec(link)?.[1] ?? null
