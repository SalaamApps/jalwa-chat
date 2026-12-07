import { createHash, randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const PUBLISH_KEY = 'updates-publish-key-that-is-at-least-32-characters'
const PUBLISH_HEADERS = { Authorization: `Bearer ${PUBLISH_KEY}` }
const SIGNATURE = Buffer.from('not checked by the server').toString('base64')
const EMBEDDED_ID = randomUUID()

type Phone = { channel: string; platform?: string; runtimeVersion: string; currentUpdateId?: string }

const createUpdatesApp = () => createTestApp(testDatabase, { settings: { UPDATES_PUBLISH_KEY: PUBLISH_KEY } })

const askAsPhone = (
  request: ReturnType<typeof createTestApp>['request'],
  { channel, platform = 'ios', runtimeVersion, currentUpdateId = EMBEDDED_ID }: Phone,
) =>
  request('GET', '/updates/manifest', {
    headers: {
      'expo-protocol-version': '1',
      'expo-platform': platform,
      'expo-runtime-version': runtimeVersion,
      'expo-channel-name': channel,
      // iOS sends ids in capitals
      'expo-current-update-id': currentUpdateId.toUpperCase(),
      'expo-embedded-update-id': EMBEDDED_ID.toUpperCase(),
    },
  })

const makeManifest = (runtimeVersion: string, bundle: Buffer) => {
  const hash = createHash('sha256').update(bundle).digest()
  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    runtimeVersion,
    launchAsset: {
      hash: hash.toString('base64url'),
      key: 'bundle',
      contentType: 'application/javascript',
      fileExtension: '.bundle',
      url: `https://chat.example.com/updates/assets/${hash.toString('hex')}`,
    },
    assets: [],
    metadata: {},
    extra: { expoClient: { version: '1.2.0' } },
  }
}

const uploadFiles = async (request: ReturnType<typeof createTestApp>['request'], files: Buffer[]) => {
  const response = await request('POST', '/updates/files', {
    headers: PUBLISH_HEADERS,
    body: {
      files: files.map((file) => ({
        sha256: createHash('sha256').update(file).digest('hex'),
        contentType: 'application/javascript',
        sizeBytes: file.length,
      })),
    },
  })
  expect(response.status).toBe(200)
  const { uploads } = (await response.json()) as { uploads: { sha256: string; url: string }[] }

  for (const upload of uploads) {
    const file = files.find((candidate) => createHash('sha256').update(candidate).digest('hex') === upload.sha256)
    await fetch(upload.url, { method: 'PUT', body: file, headers: { 'content-type': 'application/javascript' } })
  }

  return uploads
}

describe('over-the-air updates', () => {
  it('should not have publish routes when no key is set', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/updates/files', { headers: PUBLISH_HEADERS, body: { files: [] } })

    expect(response.status).toBe(404)
  })

  it('should refuse a publish with a wrong key', async () => {
    const { request } = createUpdatesApp()

    const response = await request('POST', '/updates/files', {
      headers: { Authorization: 'Bearer wrong' },
      body: { files: [] },
    })

    expect(response.status).toBe(401)
  })

  it('should refuse a phone that leaves out its runtime version', async () => {
    const { request } = createUpdatesApp()

    const response = await askAsPhone(request, { channel: 'production', runtimeVersion: '' })

    expect(response.status).toBe(422)
  })

  it('should give a phone a published update once, with its signature, and nothing once it runs it', async () => {
    const { request } = createUpdatesApp()
    const runtimeVersion = 'runtime-a'
    const bundle = Buffer.from(`console.log('${randomUUID()}')`)
    const manifest = makeManifest(runtimeVersion, bundle)
    const publish = {
      channel: 'production',
      platform: 'ios',
      runtimeVersion,
      kind: 'update',
      signature: SIGNATURE,
      allowNewRuntime: true,
    }

    expect((await askAsPhone(request, { channel: 'production', runtimeVersion })).status).toBe(204)

    const missing = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...publish, body: JSON.stringify(manifest) },
    })
    expect(missing.status).toBe(422)
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('update_files_missing')

    expect(await uploadFiles(request, [bundle])).toHaveLength(1)
    expect(await uploadFiles(request, [bundle])).toHaveLength(0)

    const body = JSON.stringify(manifest)
    const published = await request('POST', '/updates', { headers: PUBLISH_HEADERS, body: { ...publish, body } })
    expect(published.status).toBe(201)
    const again = await request('POST', '/updates', { headers: PUBLISH_HEADERS, body: { ...publish, body } })
    expect(again.status).toBe(200)

    const offered = await askAsPhone(request, { channel: 'production', runtimeVersion })
    expect(offered.status).toBe(200)
    expect(offered.headers.get('expo-protocol-version')).toBe('1')
    expect(offered.headers.get('content-type')).toMatch(/^multipart\/mixed; boundary=/)
    const text = await offered.text()
    expect(text).toContain('name="manifest"')
    expect(text).toContain(`expo-signature: sig="${SIGNATURE}", keyid="main"`)
    expect(text).toContain(`\r\n\r\n${body}\r\n`)

    const running = await askAsPhone(request, { channel: 'production', runtimeVersion, currentUpdateId: manifest.id })
    expect(running.status).toBe(204)
    expect((await askAsPhone(request, { channel: 'production', platform: 'android', runtimeVersion })).status).toBe(204)
    expect((await askAsPhone(request, { channel: 'preview', runtimeVersion })).status).toBe(204)

    const asset = await request('GET', `/updates/assets/${createHash('sha256').update(bundle).digest('hex')}`)
    expect(asset.status).toBe(302)
    const download = await fetch(asset.headers.get('location') ?? '')
    expect(Buffer.from(await download.arrayBuffer())).toEqual(bundle)
  })

  it('should roll phones on an update back to the code their build came with', async () => {
    const { request } = createUpdatesApp()
    const runtimeVersion = 'runtime-b'
    const bundle = Buffer.from(`console.log('${randomUUID()}')`)
    const manifest = makeManifest(runtimeVersion, bundle)
    const target = { channel: 'production', platform: 'ios', runtimeVersion, signature: SIGNATURE }
    await uploadFiles(request, [bundle])
    await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...target, kind: 'update', body: JSON.stringify(manifest), allowNewRuntime: true },
    })

    const rollback = JSON.stringify({
      type: 'rollBackToEmbedded',
      parameters: { commitTime: new Date().toISOString() },
    })
    const published = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...target, kind: 'rollback', body: rollback },
    })
    expect(published.status).toBe(201)

    const onUpdate = await askAsPhone(request, { channel: 'production', runtimeVersion, currentUpdateId: manifest.id })
    expect(onUpdate.status).toBe(200)
    const text = await onUpdate.text()
    expect(text).toContain('name="directive"')
    expect(text).toContain(rollback)
    expect((await askAsPhone(request, { channel: 'production', runtimeVersion })).status).toBe(204)
  })

  it('should refuse an update for a runtime version no publish has said is out, even once phones ask with it', async () => {
    const { request } = createUpdatesApp()
    const runtimeVersion = 'runtime-unreleased'
    const bundle = Buffer.from(`console.log('${randomUUID()}')`)
    await uploadFiles(request, [bundle])
    const publishFor = () => ({
      channel: 'production',
      platform: 'android',
      runtimeVersion,
      kind: 'update',
      body: JSON.stringify(makeManifest(runtimeVersion, bundle)),
      signature: SIGNATURE,
    })
    // Phones are not signed in, so what they send must not count
    await askAsPhone(request, { channel: 'production', platform: 'android', runtimeVersion })

    const refused = await request('POST', '/updates', { headers: PUBLISH_HEADERS, body: publishFor() })
    expect(refused.status).toBe(409)

    const allowed = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...publishFor(), allowNewRuntime: true },
    })
    expect(allowed.status).toBe(201)
    const next = await request('POST', '/updates', { headers: PUBLISH_HEADERS, body: publishFor() })
    expect(next.status).toBe(201)
    // A test channel's phones are the same builds
    const testChannel = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...publishFor(), channel: 'feature-x' },
    })
    expect(testChannel.status).toBe(201)
  })

  it('should refuse a manifest for another runtime version or with a file at the wrong address', async () => {
    const { request } = createUpdatesApp()
    const bundle = Buffer.from(`console.log('${randomUUID()}')`)
    await uploadFiles(request, [bundle])
    const target = {
      channel: 'production',
      platform: 'ios',
      runtimeVersion: 'runtime-c',
      kind: 'update',
      allowNewRuntime: true,
    }

    const otherRuntime = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...target, body: JSON.stringify(makeManifest('runtime-d', bundle)), signature: SIGNATURE },
    })
    expect(otherRuntime.status).toBe(422)

    const manifest = makeManifest('runtime-c', bundle)
    manifest.launchAsset.url = 'https://elsewhere.example.com/bundle.js'
    const wrongAddress = await request('POST', '/updates', {
      headers: PUBLISH_HEADERS,
      body: { ...target, body: JSON.stringify(manifest), signature: SIGNATURE },
    })
    expect(wrongAddress.status).toBe(422)
  })
})
