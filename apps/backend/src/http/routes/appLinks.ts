import { APP_LINK_PATHS } from '@jalwa/shared/appLinks'
import { Hono } from 'hono'

import type { AppEnv } from '../app.ts'

// The paths that open the app, as universal links on iPhone and App Links on Android
const APP_PATHS = [
  `/${APP_LINK_PATHS.addAccount}`,
  `/${APP_LINK_PATHS.invite}`,
  `/${APP_LINK_PATHS.message}/*`,
  `/${APP_LINK_PATHS.testUpdate}/*`,
]

// The paths the web app opens too, at the same path
const WEB_PATHS = new Set([
  `/${APP_LINK_PATHS.addAccount}`,
  `/${APP_LINK_PATHS.invite}`,
  `/${APP_LINK_PATHS.message}/*`,
])

// Shown when a link is opened where the app isn't, in a browser or on a computer. A slip's details sit after the #,
// which never reaches the server; the page drops them from the address and the browser's history too, and is never
// cached or named as a referrer. Given the web app's address, it offers the same link there, # and all, so a slip
// still fills in its sign-in.
const pageOf = (webOrigin: string | undefined) => `<!doctype html>
<html lang="en-GB">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Jalwa</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#18181f}a{color:#4f46e5}</style>
<script>var link = location.pathname + location.hash; history.replaceState(null, '', location.pathname)</script>
</head>
<body>
<h1>Open this in the Jalwa app</h1>
<p>This link opens Jalwa on a phone with the app. Install Jalwa from the App Store or Google Play, then open the link again, or scan the QR again with the phone's camera.</p>
${
  webOrigin
    ? `<p>On a computer, <a id="web" href="${webOrigin}">open it in Jalwa on the web</a>.</p>
<script>document.getElementById('web').href = ${JSON.stringify(webOrigin)} + link</script>`
    : ''
}
</body>
</html>`

/**
 * What lets the hosted service's links open the app: Apple's and Google's association files, from the team and bundle
 * ids used for pushes and the Android signing keys, each a 404 when unset, as that address isn't one the app was built
 * to open; and a page for a link opened where the app isn't.
 */
const appLinks = new Hono<AppEnv>()
  .get('/.well-known/apple-app-site-association', (c) => {
    const { APNS_TEAM_ID, APNS_BUNDLE_ID } = c.var.config
    if (!APNS_TEAM_ID || !APNS_BUNDLE_ID) return c.notFound()

    return c.json({
      applinks: {
        details: [
          { appIDs: [`${APNS_TEAM_ID}.${APNS_BUNDLE_ID}`], components: APP_PATHS.map((path) => ({ '/': path })) },
        ],
      },
    })
  })
  .get('/.well-known/assetlinks.json', (c) => {
    const { ANDROID_PACKAGE, ANDROID_CERT_SHA256 } = c.var.config
    if (!ANDROID_CERT_SHA256) return c.notFound()

    return c.json([
      {
        // Links open the app, and passwords saved for this address are offered in it, which Play's credential sharing asks for
        relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: ANDROID_PACKAGE,
          sha256_cert_fingerprints: ANDROID_CERT_SHA256.split(',').map((fingerprint) => fingerprint.trim()),
        },
      },
    ])
  })

for (const path of APP_PATHS) {
  appLinks.get(path, (c) => {
    c.header('Cache-Control', 'no-store')
    c.header('Referrer-Policy', 'no-referrer')
    return c.html(pageOf(WEB_PATHS.has(path) ? c.var.config.WEB_ORIGIN : undefined))
  })
}

export default appLinks
