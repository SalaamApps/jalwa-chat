// The app's config is app.json; this adds the hosted service's address for universal links on iPhone and App Links
// on Android when EXPO_PUBLIC_LINK_URL is an https address, as the app opens only the addresses it was built with.
// Keep the paths in step with APP_LINK_PATHS in packages/shared/src/appLinks.ts.
const PATHS = ['/add-account', '/invite', '/message/']

module.exports = ({ config }) => {
  const link = process.env.EXPO_PUBLIC_LINK_URL
  if (!link?.startsWith('https://')) return config

  // Apple's associated domains take a host without a port
  const { hostname: host } = new URL(link)
  return {
    ...config,
    ios: { ...config.ios, associatedDomains: [...(config.ios?.associatedDomains ?? []), `applinks:${host}`] },
    android: {
      ...config.android,
      intentFilters: [
        ...(config.android?.intentFilters ?? []),
        {
          action: 'VIEW',
          autoVerify: true,
          data: PATHS.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  }
}
