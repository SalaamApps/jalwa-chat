// Where links to Jalwa point: the hosted service's address, for universal links that open the app or the web, or the
// app's own scheme when none is set, as on a development build or a server of its own
export const LINK_URL = process.env.EXPO_PUBLIC_LINK_URL ?? 'jalwa://'
