import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { AppUpdateTarget } from './findLatestAppUpdate.ts'

// Whether a publisher has said a build with this runtime version is out, on any channel, as a test channel's phones
// are the same store builds
const findAppUpdateRuntime = (db: Kysely<Database>, { platform, runtimeVersion }: Omit<AppUpdateTarget, 'channel'>) =>
  db
    .selectFrom('app.app_update_runtime')
    .select('created_at')
    .where('platform', '=', platform)
    .where('runtime_version', '=', runtimeVersion)
    .executeTakeFirst()

export default findAppUpdateRuntime
