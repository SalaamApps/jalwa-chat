import { z } from 'zod'

import findPeopleNearBucketLimit from '../../domains/repair/findPeopleNearBucketLimit.ts'
import repairOrganisation from '../../domains/repair/repairOrganisation.ts'
import { BUCKETS_PER_CONNECTION_ALERT, STORAGE_GROWTH_PER_DAY_ALERT_BYTES } from '../../limits.ts'
import defineJobKind from '../JobKind.ts'
import raiseAlert from '../raiseAlert.ts'

/**
 * Every day: rebuilds every organisation's projected rows and alerts when it had to change any, since that is drift a
 * fix should explain. It also alerts about anyone whose devices sync close to PowerSync's bucket limit, so the limit
 * in service.yaml is raised before they pass it, and about any organisation whose storage grew fast in the last day.
 */
const repairJob = defineJobKind({
  name: 'repair',
  lane: 'maintenance',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 6 * 60 * 60 * 1000, // 6 hours
  backoffMs: () => 30 * 60 * 1000, // 30 mins
  everyMs: 24 * 60 * 60 * 1000, // 1 day
  run: async (context) => {
    const { db } = context
    const organisations = await db
      .selectFrom('app.organisation')
      .select('id')
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .execute()

    const drift: Record<string, number> = {}
    for (const organisation of organisations) {
      const changed = await repairOrganisation(db, organisation.id)
      if (changed > 0) drift[organisation.id] = changed
    }
    if (Object.keys(drift).length > 0) {
      await raiseAlert(context, 'The daily repair changed projected rows', { rowsChangedByOrganisation: drift })
    }

    const nearLimit = await findPeopleNearBucketLimit(db, BUCKETS_PER_CONNECTION_ALERT)
    if (nearLimit.length > 0) {
      await raiseAlert(context, 'Some people sync close to the bucket limit', { people: nearLimit })
    }

    const growth = await db
      .selectFrom('app.stored_file')
      .select('organisation_id')
      .select((eb) => eb.fn.sum<string>('size_bytes').as('bytes'))
      .where('created_at', '>', new Date(Date.now() - 24 * 60 * 60 * 1000))
      .groupBy('organisation_id')
      .having((eb) => eb.fn.sum('size_bytes'), '>', STORAGE_GROWTH_PER_DAY_ALERT_BYTES)
      .execute()
    if (growth.length > 0) {
      await raiseAlert(context, 'Storage grew fast in the last day', {
        bytesByOrganisation: Object.fromEntries(growth.map((row) => [row.organisation_id, Number(row.bytes)])),
      })
    }
  },
})

export default repairJob
