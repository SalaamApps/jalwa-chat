import fs from 'node:fs/promises'

import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import { TRIGGERS_FOLDER } from '../../../src/database/readTriggerSql.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

// Written into the migration that adds it, as the next migration drops it once a deploy has rolled out
const DEPLOY_TRIGGERS = ['workspace_member_fill_role']

describe('triggers', () => {
  it('should hold exactly the triggers in src/database/triggers', async () => {
    const files = await fs.readdir(TRIGGERS_FOLDER)
    const expected = [
      ...files.filter((file) => file.endsWith('.sql')).map((file) => file.replace(/\.sql$/, '')),
      ...DEPLOY_TRIGGERS,
    ]

    const { rows } = await sql<{ tgname: string }>`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname
    `.execute(testDatabase.db)

    expect(rows.map((row) => row.tgname)).toEqual(expected.toSorted())
  })
})

describe('audit_event_append_only', () => {
  it('should refuse to change or delete an audit event', async () => {
    const user = await testDatabase.db.insertInto('app.user').defaultValues().returning('id').executeTakeFirstOrThrow()
    const event = await testDatabase.db
      .insertInto('app.audit_event')
      .values({ actor_user_id: user.id, action: 'test', subject_type: 'user', subject_id: user.id })
      .returning('id')
      .executeTakeFirstOrThrow()

    await expect(
      testDatabase.db.updateTable('app.audit_event').set({ action: 'changed' }).where('id', '=', event.id).execute(),
    ).rejects.toThrow(/append-only/)
    await expect(testDatabase.db.deleteFrom('app.audit_event').where('id', '=', event.id).execute()).rejects.toThrow(
      /append-only/,
    )
  })
})
