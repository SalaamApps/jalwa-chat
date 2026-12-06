import { randomUUID } from 'node:crypto'

import type { Kysely } from 'kysely'
import { z } from 'zod'

import { AppUpdateKind, type Database } from '../../database/types.ts'
import UnknownRuntimeError from '../../errors/UnknownRuntimeError.ts'
import UpdateFilesMissingError from '../../errors/UpdateFilesMissingError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'
import findAppUpdateRuntime from './findAppUpdateRuntime.ts'
import type { AppUpdateTarget } from './findLatestAppUpdate.ts'
import getUpdateFileKey from './getUpdateFileKey.ts'

// Expo's update protocol, version 1: https://docs.expo.dev/technical-specs/expo-updates-1/
const AssetSchema = z.object({
  // Base64URL of the file's SHA-256, which the app checks the download against
  hash: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  key: z.string().min(1),
  contentType: z.string().min(1),
  fileExtension: z.string().optional(),
  url: z.url(),
})

const ManifestSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  runtimeVersion: z.string(),
  launchAsset: AssetSchema,
  assets: z.array(AssetSchema),
  metadata: z.record(z.string(), z.string()),
  extra: z.record(z.string(), z.unknown()),
})

const RollbackSchema = z.object({
  type: z.literal('rollBackToEmbedded'),
  parameters: z.object({ commitTime: z.iso.datetime() }),
})

export type PublishAppUpdate = AppUpdateTarget & {
  kind: AppUpdateKind
  // The manifest or directive exactly as signed
  body: string
  signature: string
  // Says a build with this runtime version is out, or about to be, so the update is not refused for it
  allowNewRuntime: boolean
}

const parseBody = <T>(schema: z.ZodType<T>, body: string): T => {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    throw new ValidationError([{ path: 'body', message: 'Not JSON' }])
  }

  const result = schema.safeParse(json)
  if (!result.success) throw ValidationError.fromZodError(result.error)
  return result.data
}

const toHex = (base64Url: string): string => Buffer.from(base64Url, 'base64url').toString('hex')

// The hashes of the manifest's files that storage does not have, or has at another address than the app will ask for
const findMissingFiles = async (storage: FileStorage, manifest: z.infer<typeof ManifestSchema>) => {
  const assets = [manifest.launchAsset, ...manifest.assets]
  const misnamed = assets.filter((asset) => !asset.url.endsWith(`/updates/assets/${toHex(asset.hash)}`))
  if (misnamed.length > 0) {
    throw new ValidationError(misnamed.map((asset) => ({ path: 'body', message: `${asset.key} has the wrong url` })))
  }

  const hashes = [...new Set(assets.map((asset) => toHex(asset.hash)))]
  const sizes = await Promise.all(hashes.map((hash) => storage.findObjectSize(getUpdateFileKey(hash))))
  return hashes.filter((_, index) => sizes[index] === null)
}

/**
 * Records an update or a rollback as the newest for its channel, platform and runtime version. It is refused for a
 * runtime version no publish has said a build has, as it would reach no phone, and an update is refused until all its
 * files are in storage, as phones would fail to download it. Publishing the same update twice records it once.
 */
const publishAppUpdate = async (
  db: Kysely<Database>,
  storage: FileStorage,
  { channel, platform, runtimeVersion, kind, body, signature, allowNewRuntime }: PublishAppUpdate,
) => {
  const target = { channel, platform, runtimeVersion }
  if (!allowNewRuntime && !(await findAppUpdateRuntime(db, target))) throw new UnknownRuntimeError()

  let id: string
  if (kind === AppUpdateKind.update) {
    const manifest = parseBody(ManifestSchema, body)
    if (manifest.runtimeVersion !== runtimeVersion) {
      throw new ValidationError([{ path: 'body', message: 'The manifest is for another runtime version' }])
    }

    const missing = await findMissingFiles(storage, manifest)
    if (missing.length > 0) throw new UpdateFilesMissingError(missing.length)
    id = manifest.id
  } else {
    parseBody(RollbackSchema, body)
    id = randomUUID()
  }

  const inserted = await db.transaction().execute(async (trx) => {
    if (allowNewRuntime) {
      await trx
        .insertInto('app.app_update_runtime')
        .values({ channel, platform, runtime_version: runtimeVersion })
        .onConflict((conflict) => conflict.doNothing())
        .execute()
    }

    return trx
      .insertInto('app.app_update')
      .values({ id, channel, platform, runtime_version: runtimeVersion, kind, body, signature })
      .onConflict((conflict) => conflict.column('id').doNothing())
      .returning('id')
      .executeTakeFirst()
  })

  return { id, isNew: inserted !== undefined }
}

export default publishAppUpdate
