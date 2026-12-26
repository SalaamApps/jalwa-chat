import { z } from 'zod'

import refreshRoleHolders from '../../domains/roles/refreshRoleHolders.ts'
import defineJobKind from '../JobKind.ts'

// Brings everyone who has a role in step after its owners change what it allows or whom it reaches
const refreshRoleHoldersJob = defineJobKind({
  name: 'refresh_role_holders',
  lane: 'bulk',
  schema: z.object({ roleId: z.uuid() }),
  maxAttempts: 10,
  alertOnFailure: true,
  leaseMs: 10 * 60 * 1000, // 10 mins
  backoffMs: (attempts) => attempts * 60 * 1000, // 1 min, 2, 3...
  run: async ({ db }, { roleId }) => {
    await refreshRoleHolders(db, roleId)
  },
})

export default refreshRoleHoldersJob
