import { FILE_MAX_BYTES } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import getFileDownloadUrl from '../../domains/files/getFileDownloadUrl.ts'
import requestFileUpload from '../../domains/files/requestFileUpload.ts'
import { SIGNED_URL_LIFETIME_SECONDS } from '../../infra/storage/createS3Storage.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema } from '../validators.ts'

export const ContentTypeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/, 'Not a content type')

const RequestFileUploadSchema = z.object({
  fileId: IdSchema.optional(),
  organisationId: IdSchema,
  contentType: ContentTypeSchema,
  sizeBytes: z.number().int().positive().max(FILE_MAX_BYTES),
})

const files = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .post('/', async (c) => {
    const { fileId = crypto.randomUUID(), ...input } = await parseJson(c, RequestFileUploadSchema)

    const result = await c.var.db
      .transaction()
      .execute((trx) => requestFileUpload(trx, c.var.actor, c.var.storage, { fileId, ...input }))

    return c.json({ ...result, expiresInSeconds: SIGNED_URL_LIFETIME_SECONDS }, 201)
  })
  .get('/:fileId/download-url', async (c) => {
    const fileId = parseIdParam(c, 'fileId', 'file')

    const url = await getFileDownloadUrl(c.var.db, c.var.actor, c.var.storage, { fileId })

    return c.json({ url, expiresInSeconds: SIGNED_URL_LIFETIME_SECONDS })
  })

export default files
