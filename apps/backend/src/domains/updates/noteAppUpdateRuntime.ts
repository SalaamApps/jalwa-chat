import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { AppUpdateTarget } from './findLatestAppUpdate.ts'

// Records that a build with this runtime version asks for updates on this channel, once
const noteAppUpdateRuntime = async (db: Kysely<Database>, { channel, platform, runtimeVersion }: AppUpdateTarget) => {
  await db
    .insertInto('app.app_update_runtime')
    .values({ channel, platform, runtime_version: runtimeVersion })
    .onConflict((conflict) => conflict.doNothing())
    .execute()
}

export default noteAppUpdateRuntime
