import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const LINKS = {
  APNS_TEAM_ID: 'TEAM123456',
  APNS_BUNDLE_ID: 'com.jalwachat.ios',
  ANDROID_CERT_SHA256: 'AA:BB, CC:DD',
}

describe('app links', () => {
  it('should serve no association files on a server without the app’s ids, as its address opens nothing', async () => {
    const { request } = createTestApp(testDatabase)

    expect((await request('GET', '/.well-known/apple-app-site-association')).status).toBe(404)
    expect((await request('GET', '/.well-known/assetlinks.json')).status).toBe(404)
  })

  it('should let the app open its slip, invite, message and test update links', async () => {
    const { request } = createTestApp(testDatabase, { settings: LINKS })

    const apple = await request('GET', '/.well-known/apple-app-site-association')
    expect(await apple.json()).toEqual({
      applinks: {
        details: [
          {
            appIDs: ['TEAM123456.com.jalwachat.ios'],
            components: [{ '/': '/add-account' }, { '/': '/invite' }, { '/': '/message/*' }, { '/': '/test-update/*' }],
          },
        ],
      },
    })

    const android = await request('GET', '/.well-known/assetlinks.json')
    expect(await android.json()).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
        target: {
          namespace: 'android_app',
          package_name: 'com.jalwachat.android',
          sha256_cert_fingerprints: ['AA:BB', 'CC:DD'],
        },
      },
    ])
  })

  it('should say to open the app when a link opens in a browser', async () => {
    const { request } = createTestApp(testDatabase)

    const page = await request(
      'GET',
      '/message/01a22e50-dadb-7f14-8fb5-9f411ff44401/01a22e50-d881-7cdf-a416-7b7ed8bc3cd4',
    )
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('Open this in the Jalwa app')
    expect([page.headers.get('cache-control'), page.headers.get('referrer-policy')]).toEqual([
      'no-store',
      'no-referrer',
    ])
  })

  it('should offer the web app on the page for a link the web app opens', async () => {
    const { request } = createTestApp(testDatabase, { settings: { WEB_ORIGIN: 'https://web.example.com/' } })

    const page = await (await request('GET', '/invite')).text()

    expect(page).toContain('<a id="web" href="https://web.example.com">')
    expect(page).toContain(`document.getElementById('web').href = "https://web.example.com" + link`)
  })

  it('should offer the web app for a slip, keeping its details after the # out of the server', async () => {
    const { request } = createTestApp(testDatabase, { settings: { WEB_ORIGIN: 'https://web.example.com' } })

    const page = await (await request('GET', '/add-account')).text()

    expect(page).toContain('var link = location.pathname + location.hash')
    expect(page).toContain(`document.getElementById('web').href = "https://web.example.com" + link`)
  })

  it('should not offer the web app for a link it does not open', async () => {
    const { request } = createTestApp(testDatabase, { settings: { WEB_ORIGIN: 'https://web.example.com' } })

    expect(await (await request('GET', '/test-update/abc')).text()).not.toContain('on the web')
  })

  it('should not mention a web app where there is none', async () => {
    const { request } = createTestApp(testDatabase)

    expect(await (await request('GET', '/invite')).text()).not.toContain('on the web')
  })
})
