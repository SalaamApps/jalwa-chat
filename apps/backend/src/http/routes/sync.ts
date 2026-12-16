import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { UploadBatchSchema } from '@jalwa/shared/uploads/UploadBatch'
import { Hono } from 'hono'

import deriveDatabaseKey from '../../domains/accounts/deriveDatabaseKey.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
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
  // PowerSync fetches the public key here to check the tokens devices give it
  .get('/jwks.json', (c) => {
    if (!c.var.powerSyncTokens) throw new NotFoundError('key')
    return c.json(c.var.powerSyncTokens.jwks)
  })
  // A device asks for a token when it connects to PowerSync and again before each one runs out
  .get('/token', requireSession, async (c) => {
    if (!c.var.powerSyncTokens) throw new NotFoundError('key')

    const { token, expiresAt } = await c.var.powerSyncTokens.signToken(c.var.session.userId)

    // The web app encrypts its database in the browser with this key, kept only in memory
    return c.json({
      token,
      expiresAt,
      powerSyncUrl: c.var.config.POWERSYNC_URL ?? null,
      databaseKey: deriveDatabaseKey(c.var.config.SECRET_KEY, c.var.session.id),
    })
  })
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
