import type { DevicePlatform } from '@jalwa/shared/devices'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'

export type AppUpdateTarget = {
  channel: string
  platform: DevicePlatform
  runtimeVersion: string
}

// The newest update or rollback published for a channel, platform and runtime version, which is what phones get
const findLatestAppUpdate = (db: Kysely<Database>, { channel, platform, runtimeVersion }: AppUpdateTarget) =>
  db
    .selectFrom('app.app_update')
    .select(['id', 'kind', 'body', 'signature'])
    .where('channel', '=', channel)
    .where('platform', '=', platform)
    .where('runtime_version', '=', runtimeVersion)
    .orderBy('created_at', 'desc')
    .limit(1)
    .executeTakeFirst()

export default findLatestAppUpdate
