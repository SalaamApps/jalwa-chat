import { z } from 'zod'

import refreshLabelCopies from '../../domains/labels/refreshLabelCopies.ts'
import defineJobKind from '../JobKind.ts'

// Brings the copies of a label in step after someone changes who sees it, where it shows or its order
const refreshLabelCopiesJob = defineJobKind({
  name: 'refresh_label_copies',
  lane: 'bulk',
  schema: z.object({ labelId: z.uuid() }),
  maxAttempts: 10,
  alertOnFailure: true,
  leaseMs: 10 * 60 * 1000, // 10 mins
  backoffMs: (attempts) => attempts * 60 * 1000, // 1 min, 2, 3...
  run: async ({ db }, { labelId }) => {
    await refreshLabelCopies(db, labelId)
  },
})

export default refreshLabelCopiesJob
