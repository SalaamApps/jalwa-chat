import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { PushNotification, PushSender } from '../../infra/push/PushSender.ts'
import type { PushDevice } from './findPushDevices.ts'

const BATCH_SIZE = 500

type Content = Omit<PushNotification, 'platform' | 'token' | 'userId'>

/**
 * Sends one notification to each device, in batches of 500, and forgets push tokens Apple or Google say are no longer
 * valid.
 */
const sendPushes = async (db: Kysely<Database>, push: PushSender, devices: PushDevice[], content: Content) => {
  for (let start = 0; start < devices.length; start += BATCH_SIZE) {
    const { invalidTokens } = await push.send(
      devices
        .slice(start, start + BATCH_SIZE)
        .map((device) => ({ ...content, platform: device.platform, token: device.token, userId: device.userId })),
    )
    if (invalidTokens.length > 0) {
      await db.updateTable('app.device').set({ push_token: null }).where('push_token', 'in', invalidTokens).execute()
    }
  }
}

export default sendPushes
