import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { AppUpdateTarget } from './findLatestAppUpdate.ts'

// Whether a publisher has said a build with this runtime version is out on this channel
const findAppUpdateRuntime = (db: Kysely<Database>, { channel, platform, runtimeVersion }: AppUpdateTarget) =>
  db
    .selectFrom('app.app_update_runtime')
    .select('created_at')
    .where('channel', '=', channel)
    .where('platform', '=', platform)
    .where('runtime_version', '=', runtimeVersion)
    .executeTakeFirst()

export default findAppUpdateRuntime
