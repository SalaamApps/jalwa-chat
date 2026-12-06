import { randomUUID } from 'node:crypto'

import { DevicePlatform } from '@jalwa/shared/devices'
import { Hono } from 'hono'
import { z } from 'zod'

import { AppUpdateKind } from '../../database/types.ts'
import findAppUpdateRuntime from '../../domains/updates/findAppUpdateRuntime.ts'
import findLatestAppUpdate, { type AppUpdateTarget } from '../../domains/updates/findLatestAppUpdate.ts'
import getUpdateFileKey from '../../domains/updates/getUpdateFileKey.ts'
import noteAppUpdateRuntime from '../../domains/updates/noteAppUpdateRuntime.ts'
import publishAppUpdate from '../../domains/updates/publishAppUpdate.ts'
import requestUpdateFileUploads from '../../domains/updates/requestUpdateFileUploads.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import UnknownRuntimeError from '../../errors/UnknownRuntimeError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import type { AppEnv } from '../app.ts'
import parseJson from '../parseJson.ts'
import requireApiKey from '../requireApiKey.ts'

// Expo's update protocol, version 1: https://docs.expo.dev/technical-specs/expo-updates-1/
const PROTOCOL_VERSION = '1'

// The update's files are an app's code and images, a few hundred of them at most
const UPDATE_FILES_MAX = 2000
const UPDATE_FILE_MAX_BYTES = 50 * 1024 * 1024 // 50 MB

const ChannelSchema = z.string().regex(/^[a-z0-9-]{1,50}$/)
const RuntimeVersionSchema = z.string().regex(/^[A-Za-z0-9._-]{1,100}$/)
const Sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/)

const TargetSchema = z.object({
  channel: ChannelSchema,
  platform: z.enum(DevicePlatform),
  runtimeVersion: RuntimeVersionSchema,
})

const ManifestRequestSchema = TargetSchema.extend({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  currentUpdateId: z.string().optional(),
  embeddedUpdateId: z.string().optional(),
})

const FileUploadsSchema = z.object({
  files: z
    .array(
      z.object({
        sha256: Sha256HexSchema,
        contentType: z.string().min(1).max(200),
        sizeBytes: z.number().int().min(0).max(UPDATE_FILE_MAX_BYTES),
      }),
    )
    .max(UPDATE_FILES_MAX),
})

const PublishSchema = TargetSchema.extend({
  kind: z.enum(AppUpdateKind),
  body: z
    .string()
    .min(1)
    .max(256 * 1024), // 256 KB
  // Base64 of an RSA-SHA256 signature made with the update key, which never reaches the server
  signature: z
    .string()
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .max(2000),
  // Lets a publish go to a runtime version no installed build has asked with yet, such as a build not yet released
  allowNewRuntime: z.boolean().default(false),
})

// Each runtime version this process has recorded, so a phone checking again does not write to the database
const NOTED_RUNTIMES_MAX = 10_000
const notedRuntimes = new Set<string>()

const noteRuntimeOnce = async (db: AppEnv['Variables']['db'], target: AppUpdateTarget) => {
  const key = `${target.channel}/${target.platform}/${target.runtimeVersion}`
  if (notedRuntimes.has(key)) return

  await noteAppUpdateRuntime(db, target)
  if (notedRuntimes.size >= NOTED_RUNTIMES_MAX) notedRuntimes.clear()
  notedRuntimes.add(key)
}

// The answer to a phone, as one multipart part named manifest or directive, with the signature the app checks
const toMultipart = (partName: 'manifest' | 'directive', body: string, signature: string) => {
  const boundary = randomUUID()
  const part = [
    `--${boundary}`,
    'content-type: application/json; charset=utf-8',
    `content-disposition: form-data; name="${partName}"`,
    `expo-signature: sig="${signature}", keyid="main"`,
    '',
    body,
    `--${boundary}--`,
    '',
  ].join('\r\n')

  return { boundary, part }
}

/**
 * Over-the-air updates of the app. Phones ask `/updates/manifest` on launch and download the files it names from
 * `/updates/assets`. Publishing is only possible when UPDATES_PUBLISH_KEY is set, and only with that key.
 */
const createUpdatesRoutes = ({ publishKey }: { publishKey: string | undefined }) => {
  const routes = new Hono<AppEnv>()
    .get('/manifest', async (c) => {
      const request = ManifestRequestSchema.safeParse({
        protocolVersion: c.req.header('expo-protocol-version'),
        platform: c.req.header('expo-platform'),
        runtimeVersion: c.req.header('expo-runtime-version'),
        channel: c.req.header('expo-channel-name'),
        currentUpdateId: c.req.header('expo-current-update-id'),
        embeddedUpdateId: c.req.header('expo-embedded-update-id'),
      })
      if (!request.success) throw ValidationError.fromZodError(request.error)
      const { channel, platform, runtimeVersion, currentUpdateId, embeddedUpdateId } = request.data
      const target = { channel, platform, runtimeVersion }

      await noteRuntimeOnce(c.var.db, target)
      const latest = await findLatestAppUpdate(c.var.db, target)

      // iOS sends update ids in capitals
      const runningId = currentUpdateId?.toLowerCase()
      const isRunningEmbedded = runningId !== undefined && runningId === embeddedUpdateId?.toLowerCase()
      const isUpToDate =
        !latest ||
        (latest.kind === AppUpdateKind.update && runningId === latest.id) ||
        (latest.kind === AppUpdateKind.rollback && isRunningEmbedded)

      c.header('expo-protocol-version', PROTOCOL_VERSION)
      c.header('expo-sfv-version', '0')
      c.header('cache-control', 'private, max-age=0')
      if (isUpToDate) return c.body(null, 204)

      const partName = latest.kind === AppUpdateKind.update ? 'manifest' : 'directive'
      const { boundary, part } = toMultipart(partName, latest.body, latest.signature)
      return c.body(part, 200, { 'content-type': `multipart/mixed; boundary=${boundary}` })
    })
    .get('/assets/:hash', async (c) => {
      const hash = Sha256HexSchema.safeParse(c.req.param('hash'))
      if (!hash.success) throw new NotFoundError('file')

      // A file that was never uploaded is answered by storage with a 404
      const url = await c.var.storage.createDownloadUrl(getUpdateFileKey(hash.data), {
        fileName: hash.data,
        contentType: 'application/octet-stream',
      })
      return c.redirect(url, 302)
    })

  if (!publishKey) return routes

  return routes
    .use('/files', requireApiKey(publishKey))
    .post('/files', async (c) => {
      const { files } = await parseJson(c, FileUploadsSchema)

      const uploads = await requestUpdateFileUploads(c.var.storage, files)

      return c.json({ uploads })
    })
    .use('/', requireApiKey(publishKey))
    .post('/', async (c) => {
      const { allowNewRuntime, ...input } = await parseJson(c, PublishSchema)
      const { channel, platform, runtimeVersion } = input

      const firstSeenAt = await findAppUpdateRuntime(c.var.db, { channel, platform, runtimeVersion })
      if (!firstSeenAt && !allowNewRuntime) throw new UnknownRuntimeError()

      const { id, isNew } = await publishAppUpdate(c.var.db, c.var.storage, input)

      return c.json({ id }, isNew ? 201 : 200)
    })
}

export default createUpdatesRoutes
