import type { UpdateInfo } from 'expo-updates'

export type UpdateStatus = 'none' | 'ready' | 'urgent'

type UpdateState = { isUpdatePending: boolean; downloadedUpdate?: UpdateInfo }

// Set by the publish script's --urgent, in the signed manifest
const isMarkedUrgent = (update: UpdateInfo) =>
  update.manifest !== undefined &&
  'metadata' in update.manifest &&
  'urgent' in update.manifest.metadata &&
  update.manifest.metadata.urgent === 'true'

/**
 * Whether a downloaded update waits for a restart, and whether it is urgent. A rollback always is, as one is only
 * published when an update went wrong.
 */
const updateStatusOf = ({ isUpdatePending, downloadedUpdate }: UpdateState): UpdateStatus => {
  if (!isUpdatePending || !downloadedUpdate) return 'none'
  if (downloadedUpdate.manifest === undefined || isMarkedUrgent(downloadedUpdate)) return 'urgent'
  return 'ready'
}

export default updateStatusOf
