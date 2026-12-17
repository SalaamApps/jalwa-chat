import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import listRoomInvites from '../../../../src/domains/admin/listRoomInvites.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(work: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(work)

describe('listRoomInvites', () => {
  it('should list the invites naming the room or giving a label that brings people in, and no others', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const other = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Other' })
    const parents = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.people,
        audience: LabelAudience.everyone,
        name: 'Parents',
      }),
    )
    await run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: room.id, labelId: parents.id }))
    const invite = (email: string, input: { roomIds?: string[]; labelIds?: string[] }) =>
      run((trx) =>
        inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member, ...input }),
      )
    await invite('named@example.com', { roomIds: [room.id] })
    await invite('labelled@example.com', { labelIds: [parents.id] })
    await invite('elsewhere@example.com', { roomIds: [other.id] })

    const invites = await listRoomInvites(testDatabase.db, ownerActor, { roomId: room.id })

    expect(invites.map((each) => each.email)).toEqual(['labelled@example.com', 'named@example.com'])
  })

  it('should list every invite for a workspace room', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })
    await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email: 'any@example.com',
        role: WorkspaceRole.member,
      }),
    )

    const invites = await listRoomInvites(testDatabase.db, ownerActor, { roomId: room.id })

    expect(invites.map((each) => each.email)).toEqual(['any@example.com'])
  })

  it('should refuse a room admin who does not send invites', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: true }))
    const actor = await loadActor(testDatabase.db, member.userId)

    await expect(listRoomInvites(testDatabase.db, actor, { roomId: room.id })).rejects.toThrow(ForbiddenError)
  })
})
