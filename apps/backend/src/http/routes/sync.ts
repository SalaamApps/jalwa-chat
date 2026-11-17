import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { UploadBatchSchema } from '@jalwa/shared/uploads/UploadBatch'
import { Hono } from 'hono'

import uploadBatch from '../../sync/uploadBatch.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'

const sync = new Hono<ActorEnv>()
  // The app checks this when it starts and before it uploads. Below the minimum, it shows an update screen and holds
  // its upload queue until it is updated, so no write is dropped.
  .get('/version', (c) =>
    c.json({
      currentSchemaVersion: CURRENT_UPLOAD_SCHEMA_VERSION,
      minimumSchemaVersion: c.var.config.MIN_UPLOAD_SCHEMA_VERSION,
    }),
  )
  .post('/upload', requireSession, requireActor, async (c) => {
    const batch = await parseJson(c, UploadBatchSchema)

    const result = await uploadBatch(
      {
        db: c.var.db,
        storage: c.var.storage,
        actor: c.var.actor,
        minimumSchemaVersion: c.var.config.MIN_UPLOAD_SCHEMA_VERSION,
      },
      batch,
    )

    return c.json(result)
  })

export default sync
