import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import listOrganisationsWithUsage from '../../../../src/domains/provisioning/listOrganisationsWithUsage.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const DAY_MS = 24 * 60 * 60 * 1000

describe('listOrganisationsWithUsage', () => {
  it('should count people by when their sessions were last used, and only messages from the last 30 days', async () => {
    const { db } = testDatabase
    const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(db)
    const member = await addTestWorkspaceMember(db, { organisationId: organisation.id, workspaceId: workspace.id })
    const room = await createTestRoom(db, ownerActor, { workspaceId: workspace.id, memberUserIds: [member.userId] })

    const lastWeek = new Date(Date.now() - 10 * DAY_MS)
    await db
      .insertInto('app.session')
      .values([
        { user_id: owner.id, token_hash: crypto.randomUUID() },
        { user_id: member.userId, token_hash: crypto.randomUUID(), last_used_at: lastWeek },
      ])
      .execute()
    await postTestMessage(db, ownerActor, { roomId: room.id })
    const old = await postTestMessage(db, ownerActor, { roomId: room.id })
    await db
      .updateTable('sync.message')
      .set({ created_at: sql`now() - interval '31 days'` })
      .where('id', '=', old.id)
      .execute()

    const [listed] = await listOrganisationsWithUsage(db, { organisationIds: [organisation.id], limit: 1 })

    expect(listed).toMatchObject({ active_people_7d: 1, active_people_30d: 2, messages_30d: 1 })
    expect(listed?.last_active_at?.getTime()).toBeGreaterThan(lastWeek.getTime())
  })

  it('should give no activity to an organisation nobody has used', async () => {
    const { db } = testDatabase
    const { organisation } = await createTestOrganisation(db)

    const [listed] = await listOrganisationsWithUsage(db, { organisationIds: [organisation.id], limit: 1 })

    expect(listed).toMatchObject({ active_people_7d: 0, active_people_30d: 0, messages_30d: 0, last_active_at: null })
  })
})
