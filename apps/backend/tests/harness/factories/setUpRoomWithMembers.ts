import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import loadActor from '../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from './addTestWorkspaceMember.ts'
import createTestOrganisation from './createTestOrganisation.ts'
import createTestRoom from './createTestRoom.ts'

/**
 * An organisation with a room that Jane and Sam are members of, and Olly, who is in the workspace but not the room.
 * The common starting point for tests of what devices write.
 */
const setUpRoomWithMembers = async (db: Kysely<Database>) => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(db)
  const add = () => addTestWorkspaceMember(db, { organisationId: organisation.id, workspaceId: workspace.id })
  const [janeMember, samMember, ollyMember] = await Promise.all([add(), add(), add()])
  const room = await createTestRoom(db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [janeMember.userId, samMember.userId],
  })
  const [jane, sam, olly] = await Promise.all([
    loadActor(db, janeMember.userId),
    loadActor(db, samMember.userId),
    loadActor(db, ollyMember.userId),
  ])

  return { organisation, workspace, owner, ownerActor, room, jane, sam, olly }
}

export default setUpRoomWithMembers
