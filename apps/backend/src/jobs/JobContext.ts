import type { Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import type { Mailer } from '../infra/mailer/Mailer.ts'
import type { PushSender } from '../infra/push/PushSender.ts'
import type { FileStorage } from '../infra/storage/FileStorage.ts'

// What a job's run function is given
export type JobContext = {
  db: Kysely<Database>
  mailer: Mailer
  push: PushSender
  storage: FileStorage
}
