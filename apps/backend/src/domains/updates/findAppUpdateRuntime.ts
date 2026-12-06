import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { AppUpdateTarget } from './findLatestAppUpdate.ts'

// When a build with this runtime version first asked for updates on this channel, or null if none has
const findAppUpdateRuntime = async (db: Kysely<Database>, { channel, platform, runtimeVersion }: AppUpdateTarget) => {
  const runtime = await db
    .selectFrom('app.app_update_runtime')
    .select('first_seen_at')
    .where('channel', '=', channel)
    .where('platform', '=', platform)
    .where('runtime_version', '=', runtimeVersion)
    .executeTakeFirst()

  return runtime?.first_seen_at ?? null
}

export default findAppUpdateRuntime
