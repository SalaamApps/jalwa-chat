import type { Database } from '@jalwa/client/schema'
import { wrapPowerSyncWithKysely } from '@powersync/kysely-driver'
import { usePowerSync } from '@powersync/react'
import { useMemo } from 'react'

// The device's database as Kysely, for the shared queries in @jalwa/client
const useClientDatabase = () => {
  const powerSync = usePowerSync()
  return useMemo(() => wrapPowerSyncWithKysely<Database>(powerSync), [powerSync])
}

export default useClientDatabase
