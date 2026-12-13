// What the app is built with, from VITE_ variables at build time (see .env.example), an empty one counting as unset.
// A self-hosted server builds its own copy with its own addresses.

// The backend, which the browser calls directly; it lets this app's address in with WEB_ORIGIN
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:3000'

// Where links to Jalwa point, as in the phone app: the hosted service's address for universal links, or the app's own
// scheme when none is set
export const LINK_URL = (import.meta.env.VITE_LINK_URL as string | undefined) || 'jalwa://'

// Where people ask for what the app can't do yet, such as deleting a workspace. Unset, the app names no address.
export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) || null

// The hosted service's subscription page, linked for owners. Unset on a server of its own.
export const BILLING_URL = (import.meta.env.VITE_BILLING_URL as string | undefined) || null

// Tells this build from the next, so a tab left open across a deploy can offer to reload (vite.config.ts sets it)
export const BUILD_ID = import.meta.env.VITE_BUILD_ID as string
