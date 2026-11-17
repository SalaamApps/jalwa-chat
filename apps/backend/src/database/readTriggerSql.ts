import fs from 'node:fs/promises'
import path from 'node:path'

import { type RawBuilder, sql } from 'kysely'

export const TRIGGERS_FOLDER = path.join(import.meta.dirname, 'triggers')

/**
 * Reads a trigger's SQL from src/database/triggers. Each trigger lives in a file named after it, so a test can check
 * that the database holds no trigger the folder does not.
 */
const readTriggerSql = async (triggerName: string): Promise<RawBuilder<unknown>> => {
  const contents = await fs.readFile(path.join(TRIGGERS_FOLDER, `${triggerName}.sql`), 'utf8')
  return sql.raw(contents)
}

export default readTriggerSql
