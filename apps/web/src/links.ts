// Where links to Jalwa point, as in the app: the hosted service's address for universal links, or the app's own
// scheme when none is set
export const LINK_URL = (import.meta.env.VITE_LINK_URL as string | undefined) ?? 'jalwa://'
