import { DeviceProblemKind } from '@jalwa/shared/devices'
import type { PowerSyncDatabase } from '@powersync/react-native'

import { reportProblem } from '../problems/problemReports.ts'

// shortcut: tells a phone being offline from a real failure by the error's words; read NetInfo if admins see noise
const OFFLINE = /network|timed? ?out|offline|abort|failed to fetch|socket|internet/i

/**
 * Reports a sync that fails for a reason other than the phone being offline, such as the server refusing the account's
 * token, so an admin can see why someone isn't getting messages. Returns a function that stops it.
 */
const reportSyncProblems = (db: Pick<PowerSyncDatabase, 'currentStatus' | 'registerListener'>, userId: string) =>
  db.registerListener({
    statusChanged: (status) => {
      const error = status.downloadError ?? status.uploadError
      if (!error || OFFLINE.test(`${error.name} ${error.message}`)) return

      reportProblem(DeviceProblemKind.sync, error, { userId })
    },
  })

export default reportSyncProblems
