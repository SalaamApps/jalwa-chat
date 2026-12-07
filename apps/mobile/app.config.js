const fs = require('node:fs')
const path = require('node:path')

// Keep the paths in step with APP_LINK_PATHS in packages/shared/src/appLinks.ts
const PATHS = ['/add-account', '/invite', '/message/', '/test-update/']

// The certificate the app checks each update's signature against. A server of its own replaces it with its own, made
// with `npx expo-updates codesigning:generate`, as only the holder of the matching private key can publish
const UPDATES_CERTIFICATE = 'certs/certificate.pem'

// Over-the-air updates come from the backend the app is built for, and only once there is a certificate
const withUpdates = (config) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL
  if (!apiUrl || !fs.existsSync(path.join(__dirname, UPDATES_CERTIFICATE))) {
    return { ...config, updates: { enabled: false } }
  }

  return {
    ...config,
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
      url: `${apiUrl}/updates/manifest`,
      requestHeaders: { 'expo-channel-name': process.env.UPDATES_CHANNEL ?? 'production' },
      codeSigningCertificate: `./${UPDATES_CERTIFICATE}`,
      codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
      // The app checks for itself, so it can wait for an update on a first launch and offer one later
      checkAutomatically: 'ON_ERROR_RECOVERY',
    },
  }
}

// Adds the hosted service's address for universal links on iPhone and App Links on Android when EXPO_PUBLIC_LINK_URL
// is an https address, as the app opens only the addresses it was built with
const withAppLinks = (config) => {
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

// Android gets pushes through Firebase, from the project's google-services.json. It's in the repository like the
// certificate, as its contents are part of Android's runtime version, so store builds and updates must see the same
// file. A server of its own replaces it with its own project's, or leaves it out for no pushes on Android
const GOOGLE_SERVICES_FILE = 'google-services.json'
const withFirebase = (config) => {
  if (!fs.existsSync(path.join(__dirname, GOOGLE_SERVICES_FILE))) return config
  return { ...config, android: { ...config.android, googleServicesFile: `./${GOOGLE_SERVICES_FILE}` } }
}

// The app's config is app.json; this adds what depends on the build's settings
module.exports = ({ config }) => withFirebase(withAppLinks(withUpdates(config)))
