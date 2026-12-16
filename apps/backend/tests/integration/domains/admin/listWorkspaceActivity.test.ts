import { WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import listWorkspaceActivity from '../../../../src/domains/admin/listWorkspaceActivity.ts'
import { ACTIVITY_PAGE_SIZE } from '../../../../src/limits.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('listWorkspaceActivity', () => {
  it('should page through both kinds of event newest first, each once, leaving out other workspaces', async () => {
    const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.member,
    })
    const event = (workspaceId: string | null, subjectId: string) => ({
      organisation_id: organisation.id,
      workspace_id: workspaceId,
      actor_user_id: owner.id,
      action: workspaceId ? 'room.update' : 'member.suspend',
      subject_type: workspaceId ? 'room' : 'user',
      subject_id: subjectId,
    })
    // One at a time, so ids rise in the order written
    const written: string[] = []
    for (let index = 0; index < ACTIVITY_PAGE_SIZE + 20; index++) {
      const row = index % 10 === 0 ? event(null, member.userId) : event(workspace.id, crypto.randomUUID())
      const { id } = await testDatabase.db
        .insertInto('app.audit_event')
        .values(row)
        .returning('id')
        .executeTakeFirstOrThrow()
      written.push(id)
    }
    // An organisation-wide event about someone outside the workspace stays out
    await testDatabase.db.insertInto('app.audit_event').values(event(null, crypto.randomUUID())).execute()

    const firstPage = await listWorkspaceActivity(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const secondPage = await listWorkspaceActivity(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      beforeId: firstPage.at(-1)?.id,
    })

    const newestFirst = written.toReversed()
    expect(firstPage.map((row) => row.id)).toEqual(newestFirst.slice(0, ACTIVITY_PAGE_SIZE))
    // Then the events making the organisation wrote, older than all of these
    expect(secondPage.map((row) => row.id).slice(0, 20)).toEqual(newestFirst.slice(ACTIVITY_PAGE_SIZE))
    expect(secondPage.slice(20).every((row) => row.action !== 'member.suspend')).toBe(true)
  })
})
