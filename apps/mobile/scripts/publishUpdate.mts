// Publishes an over-the-air update of the app, or a rollback, to the backend the app is built for. Run from
// apps/mobile with the same settings as the store build, so the update has the same runtime version:
//
//   EXPO_PUBLIC_API_URL=https://api.example.com UPDATES_PUBLISH_KEY=... UPDATES_PRIVATE_KEY="$(cat private-key.pem)" \
//     npm run publish-update -- [--platform ios|android] [--channel production] [--urgent] [--rollback] \
//     [--allow-new-runtime]
//
// Publishing to a channel other than production prints a link, and its QR, that switches a phone to that channel.
//
// See docs/contributing/mobile.md#releasing.
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID, sign, verify, X509Certificate } from 'node:crypto'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

import { testUpdateLinkOf } from '@jalwa/shared/appLinks'
import { qrModulesOf } from '@jalwa/shared/signInSlips'

type Platform = 'ios' | 'android'

type ExportMetadata = {
  fileMetadata: Record<Platform, { bundle: string; assets: { path: string; ext: string }[] }>
}

type UpdateFile = { path: string; sha256: string; contentType: string; sizeBytes: number }

const CERTIFICATE_PATH = 'certs/certificate.pem'
const STORE_CHANNEL = 'production'

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  otf: 'font/otf',
  json: 'application/json',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
}

const { values: options } = parseArgs({
  options: {
    platform: { type: 'string', multiple: true, default: ['ios', 'android'] },
    channel: { type: 'string', default: STORE_CHANNEL },
    urgent: { type: 'boolean', default: false },
    rollback: { type: 'boolean', default: false },
    'allow-new-runtime': { type: 'boolean', default: false },
  },
})

const requireSetting = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}`)
  return value
}

const apiUrl = requireSetting('EXPO_PUBLIC_API_URL').replace(/\/$/, '')
const publishKey = requireSetting('UPDATES_PUBLISH_KEY')
const privateKey = requireSetting('UPDATES_PRIVATE_KEY')
const platforms = options.platform.map((platform): Platform => {
  if (platform !== 'ios' && platform !== 'android') throw new Error(`Unknown platform ${platform}`)
  return platform
})

const { hostname, protocol } = new URL(apiUrl)
if (protocol !== 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
  throw new Error('EXPO_PUBLIC_API_URL must be https, as phones download the update from it')
}

const run = (command: string, args: string[]) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 })

const api = async (path: string, body: unknown) => {
  const response = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${publishKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await response.json()) as unknown
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${JSON.stringify(json)}`)
  return json
}

// The app checks this signature against its built-in certificate, so a key that doesn't match would ship an update
// no phone takes
const signBody = (body: string) => {
  const signature = sign('sha256', Buffer.from(body), privateKey).toString('base64')
  const { publicKey } = new X509Certificate(readFileSync(CERTIFICATE_PATH))
  if (!verify('sha256', Buffer.from(body), publicKey, Buffer.from(signature, 'base64'))) {
    throw new Error(`UPDATES_PRIVATE_KEY does not match ${CERTIFICATE_PATH}`)
  }
  return signature
}

const runtimeVersionOf = (platform: Platform) => {
  const resolved = JSON.parse(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform])) as {
    runtimeVersion: string | null
  }
  if (!resolved.runtimeVersion) throw new Error('The app has no runtime version; is EXPO_PUBLIC_API_URL set?')
  return resolved.runtimeVersion
}

const describeFile = (path: string, contentType: string): UpdateFile => {
  const contents = readFileSync(path)
  return {
    path,
    sha256: createHash('sha256').update(contents).digest('hex'),
    contentType,
    sizeBytes: contents.length,
  }
}

// The manifest's entry for a file, named by the address the backend serves it at
const assetOf = (file: UpdateFile, fileExtension: string) => ({
  hash: Buffer.from(file.sha256, 'hex').toString('base64url'),
  key: createHash('md5').update(readFileSync(file.path)).digest('hex'),
  contentType: file.contentType,
  fileExtension,
  url: `${apiUrl}/updates/assets/${file.sha256}`,
})

const uploadFiles = async (files: UpdateFile[]) => {
  const unique = [...new Map(files.map((file) => [file.sha256, file])).values()]
  const { uploads } = (await api('/updates/files', {
    files: unique.map(({ sha256, contentType, sizeBytes }) => ({ sha256, contentType, sizeBytes })),
  })) as { uploads: { sha256: string; url: string }[] }

  for (const upload of uploads) {
    const file = unique.find(({ sha256 }) => sha256 === upload.sha256)
    if (!file) continue
    const response = await fetch(upload.url, {
      method: 'PUT',
      headers: { 'Content-Type': file.contentType },
      body: readFileSync(file.path),
    })
    if (!response.ok) throw new Error(`Uploading ${file.path} failed with ${response.status}`)
  }
  console.log(`[UPDATES] Uploaded ${uploads.length} of ${unique.length} files; the rest were already there`)
}

const publish = async (platform: Platform, runtimeVersion: string, kind: 'update' | 'rollback', body: string) => {
  const { id } = (await api('/updates', {
    channel: options.channel,
    platform,
    runtimeVersion,
    kind,
    body,
    signature: signBody(body),
    allowNewRuntime: options['allow-new-runtime'],
  })) as { id: string }
  console.log(`[UPDATES] Published ${kind} ${id} for ${platform}, runtime ${runtimeVersion}, on ${options.channel}`)
}

const publishRollback = async () => {
  const body = JSON.stringify({ type: 'rollBackToEmbedded', parameters: { commitTime: new Date().toISOString() } })
  for (const platform of platforms) await publish(platform, runtimeVersionOf(platform), 'rollback', body)
}

const publishUpdate = async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'jalwa-update-'))
  try {
    run('npx', [
      'expo',
      'export',
      ...platforms.flatMap((platform) => ['--platform', platform]),
      '--output-dir',
      outputDir,
    ])
    const metadata = JSON.parse(readFileSync(join(outputDir, 'metadata.json'), 'utf8')) as ExportMetadata
    // What Constants.expoConfig gives the app once it runs the update
    const expoClient = JSON.parse(run('npx', ['expo', 'config', '--type', 'public', '--json'])) as unknown

    const manifests = platforms.map((platform) => {
      const { bundle, assets } = metadata.fileMetadata[platform]
      const launchFile = describeFile(join(outputDir, bundle), 'application/javascript')
      const assetFiles = assets.map(({ path, ext }) => ({
        file: describeFile(join(outputDir, path), CONTENT_TYPES[ext] ?? 'application/octet-stream'),
        ext,
      }))
      const runtimeVersion = runtimeVersionOf(platform)
      const manifest = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        runtimeVersion,
        launchAsset: assetOf(launchFile, '.bundle'),
        assets: assetFiles.map(({ file, ext }) => assetOf(file, `.${ext}`)),
        metadata: options.urgent ? { urgent: 'true' } : {},
        extra: { expoClient },
      }
      return {
        platform,
        runtimeVersion,
        body: JSON.stringify(manifest),
        files: [launchFile, ...assetFiles.map(({ file }) => file)],
      }
    })

    await uploadFiles(manifests.flatMap(({ files }) => files))
    for (const { platform, runtimeVersion, body } of manifests) await publish(platform, runtimeVersion, 'update', body)
  } finally {
    rmSync(outputDir, { recursive: true, force: true })
  }
}

// The link's QR for a terminal, two rows of squares to a line. Light squares are drawn, so it scans on a dark
// background such as GitHub's log, with a margin of light around it
const terminalQrOf = (text: string) => {
  const modules = qrModulesOf(text)
  const MARGIN = 2
  const size = modules.length + MARGIN * 2
  const isLight = (row: number, column: number) => !modules[row - MARGIN]?.[column - MARGIN]

  const lines: string[] = []
  for (let row = 0; row < size; row += 2) {
    const squares = Array.from({ length: size }, (_, column) => {
      const top = isLight(row, column)
      const bottom = isLight(row + 1, column)
      if (top && bottom) return '█'
      if (top) return '▀'
      return bottom ? '▄' : ' '
    })
    lines.push(squares.join(''))
  }
  return lines.join('\n')
}

// Testers open this, or scan its QR, to switch their phone to the channel
const announceTestChannel = () => {
  const link = testUpdateLinkOf(process.env.EXPO_PUBLIC_LINK_URL ?? 'jalwa://', options.channel)
  console.log(`[UPDATES] To try it, open ${link} on a phone with the app, or scan this:\n${terminalQrOf(link)}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `To try it, open ${link} on a phone with the app.\n`)
  }
}

await (options.rollback ? publishRollback() : publishUpdate())
if (!options.rollback && options.channel !== STORE_CHANNEL) announceTestChannel()
