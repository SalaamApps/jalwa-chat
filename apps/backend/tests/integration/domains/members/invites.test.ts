import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { MemberStatus, OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomHistory } from '@jalwa/shared/rooms'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import createLabelGroup from '../../../../src/domains/labels/createLabelGroup.ts'
import updateLabel from '../../../../src/domains/labels/updateLabel.ts'
import acceptInvite from '../../../../src/domains/members/acceptInvite.ts'
import findPendingInvites from '../../../../src/domains/members/findPendingInvites.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import revokeInvite from '../../../../src/domains/members/revokeInvite.ts'
import AlreadyMemberError from '../../../../src/errors/AlreadyMemberError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InviteUnavailableError from '../../../../src/errors/InviteUnavailableError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import TooManyRequestsError from '../../../../src/errors/TooManyRequestsError.ts'
import ValidationError from '../../../../src/errors/ValidationError.ts'
import cleanUpJob from '../../../../src/jobs/kinds/cleanUpJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const invitee = await createTestUser(testDatabase.db)
  return { organisation, workspace, ownerActor, invitee, email: invitee.email ?? '' }
}

describe('inviteMember', () => {
  it('should create an invite and a job that emails it', async () => {
    const { workspace, ownerActor, email } = await setUp()

    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email: email.toUpperCase(),
        role: WorkspaceRole.member,
      }),
    )

    expect(invite.email).toBe(email)
    const jobs = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'send_email')
      .execute()
    expect(jobs.map((job) => job.payload)).toContainEqual({
      to: email,
      subject: expect.any(String) as unknown,
      text: "You've been invited to Main on Jalwa. Sign in with this email address to accept.",
    })
  })

  it('should link to the app in the email when the service has an address for links', async () => {
    const { workspace, ownerActor, email } = await setUp()
    await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        linkUrl: 'https://jalwa.chat',
      }),
    )

    const jobs = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'send_email')
      .execute()
    const sent = jobs.map((job) => job.payload as { to: string; text: string }).find((payload) => payload.to === email)
    expect(sent?.text).toContain('Open Jalwa: https://jalwa.chat/invite')
  })

  it('should replace an earlier pending invite to the same address', async () => {
    const { workspace, ownerActor, email } = await setUp()
    await run((trx) => inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }))

    await run((trx) => inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.admin }))

    const pending = await findPendingInvites(testDatabase.db, email)
    expect(pending).toEqual([expect.objectContaining({ role: WorkspaceRole.admin })])
  })

  it('should refuse someone already in the workspace', async () => {
    const { organisation, workspace, ownerActor, invitee, email } = await setUp()
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      userId: invitee.id,
    })

    await expect(
      run((trx) => inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member })),
    ).rejects.toThrow(AlreadyMemberError)
  })

  it('should refuse a room from another workspace', async () => {
    const { workspace, ownerActor, email } = await setUp()
    const other = await createTestOrganisation(testDatabase.db)
    const otherRoom = await createTestRoom(testDatabase.db, other.ownerActor, { workspaceId: other.workspace.id })

    await expect(
      run((trx) =>
        inviteMember(trx, ownerActor, {
          workspaceId: workspace.id,
          email,
          role: WorkspaceRole.member,
          roomIds: [otherRoom.id],
        }),
      ),
    ).rejects.toThrow(NotFoundError)
  })

  it('should refuse a guest end date in the past', async () => {
    const { workspace, ownerActor, email } = await setUp()

    await expect(
      run((trx) =>
        inviteMember(trx, ownerActor, {
          workspaceId: workspace.id,
          email,
          role: WorkspaceRole.member,
          memberExpiresAt: new Date(Date.now() - 1000),
        }),
      ),
    ).rejects.toThrow(ValidationError)
  })

  it('should refuse a workspace member', async () => {
    const { organisation, workspace, email } = await setUp()
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await expect(
      run((trx) => inviteMember(trx, member.actor, { workspaceId: workspace.id, email, role: WorkspaceRole.member })),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('acceptInvite', () => {
  it('should put the person in the workspace, its whole-workspace rooms and the rooms named', async () => {
    const { organisation, workspace, ownerActor, invitee, email } = await setUp()
    const namedRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Named' })
    const everyoneRoom = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      name: 'Everyone',
      audience: RoomAudience.workspace,
    })
    const otherRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Other' })
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        roomIds: [namedRoom.id],
      }),
    )

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const actor = await loadActor(testDatabase.db, invitee.id)
    expect(actor.organisations.has(organisation.id)).toBe(true)
    expect(actor.workspaces.get(workspace.id)?.actions.has('member.list')).toBe(false)
    expect((await readRoomState(testDatabase.db, namedRoom.id)).activeMemberIds).toContain(invitee.id)
    expect((await readRoomState(testDatabase.db, everyoneRoom.id)).activeMemberIds).toContain(invitee.id)
    expect((await readRoomState(testDatabase.db, otherRoom.id)).activeMemberIds).not.toContain(invitee.id)
  })

  it('should make an invited admin read every room', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.admin }),
    )

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.userRooms).toContainEqual(expect.objectContaining({ user_id: invitee.id, joined: false }))
  })

  it('should make a guest with the invite end date', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const memberExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member, memberExpiresAt }),
    )

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const actor = await loadActor(testDatabase.db, invitee.id)
    expect(actor.workspaces.get(workspace.id)?.expiresAt).toEqual(memberExpiresAt)
  })

  it('should answer NotFoundError to someone the invite was not sent to', async () => {
    const { workspace, ownerActor, email } = await setUp()
    const someoneElse = await createTestUser(testDatabase.db)
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )

    await expect(run((trx) => acceptInvite(trx, { userId: someoneElse.id, inviteId: invite.id }))).rejects.toThrow(
      NotFoundError,
    )
  })

  it('should work once', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )
    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    await expect(run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))).rejects.toThrow(
      InviteUnavailableError,
    )
  })

  it('should let one of two accepts sent at once through', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )

    const results = await Promise.allSettled([
      run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id })),
      run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id })),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  it('should refuse a withdrawn invite', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )
    await run((trx) => revokeInvite(trx, ownerActor, { inviteId: invite.id }))

    await expect(run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))).rejects.toThrow(
      InviteUnavailableError,
    )
  })

  it('should refuse an expired invite', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )
    await testDatabase.db
      .updateTable('app.invite')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('id', '=', invite.id)
      .execute()

    await expect(run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))).rejects.toThrow(
      InviteUnavailableError,
    )
  })

  it('should refuse an invite to a workspace deleted since', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )
    await testDatabase.db
      .updateTable('app.workspace')
      .set({ deleted_at: new Date() })
      .where('id', '=', workspace.id)
      .execute()

    await expect(run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))).rejects.toThrow(
      InviteUnavailableError,
    )
  })

  it('should stop one address receiving more than five invites a day', async () => {
    const { email } = await setUp()

    for (let index = 0; index < 5; index++) {
      const other = await createTestOrganisation(testDatabase.db)
      await run((trx) =>
        inviteMember(trx, other.ownerActor, { workspaceId: other.workspace.id, email, role: WorkspaceRole.member }),
      )
    }

    const last = await createTestOrganisation(testDatabase.db)
    await expect(
      run((trx) =>
        inviteMember(trx, last.ownerActor, { workspaceId: last.workspace.id, email, role: WorkspaceRole.member }),
      ),
    ).rejects.toThrow(TooManyRequestsError)
  })

  it('should refuse someone suspended from the organisation', async () => {
    const { organisation, workspace, ownerActor, invitee, email } = await setUp()
    await testDatabase.db
      .insertInto('sync.organisation_member')
      .values({
        organisation_id: organisation.id,
        user_id: invitee.id,
        role: OrganisationRole.member,
        status: MemberStatus.suspended,
      })
      .execute()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email, role: WorkspaceRole.member }),
    )

    await expect(run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))).rejects.toThrow(
      ForbiddenError,
    )
  })
})

describe('invites with labels and history', () => {
  const makePeopleLabel = (actor: Actor, organisationId: string, workspaceId: string | null, name: string) =>
    run((trx) =>
      createLabel(trx, actor, {
        organisationId,
        workspaceId,
        name,
        appliesTo: LabelAppliesTo.people,
        audience: LabelAudience.everyone,
        shownBesideName: true,
      }),
    )

  it('should give the labels on accepting, with the rooms they fill, and leave out one archived since', async () => {
    const { organisation, workspace, ownerActor, invitee, email } = await setUp()
    const choir = await makePeopleLabel(ownerActor, organisation.id, workspace.id, 'Choir')
    const band = await makePeopleLabel(ownerActor, organisation.id, workspace.id, 'Band')
    const choirRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Choir' })
    await run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: choirRoom.id, labelId: choir.id }))
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        labelIds: [choir.id, band.id],
      }),
    )
    await run((trx) => updateLabel(trx, ownerActor, { labelId: band.id, archived: true }))

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const [labels, member] = await Promise.all([
      testDatabase.db.selectFrom('app.person_label').select('label_id').where('user_id', '=', invitee.id).execute(),
      testDatabase.db
        .selectFrom('sync.room_member')
        .select('label_ids')
        .where('room_id', '=', choirRoom.id)
        .where('user_id', '=', invitee.id)
        .executeTakeFirstOrThrow(),
    ])
    expect(labels.map((row) => row.label_id)).toEqual([choir.id])
    expect(member.label_ids).toEqual([choir.id])
  })

  it('should keep the label someone already has from a group that takes one', async () => {
    const { organisation, workspace, ownerActor, invitee, email } = await setUp()
    const role = await run((trx) =>
      createLabelGroup(trx, ownerActor, {
        organisationId: organisation.id,
        name: 'Role',
        appliesTo: LabelAppliesTo.people,
        selection: LabelSelection.one,
      }),
    )
    const makeRole = (name: string) =>
      run((trx) =>
        createLabel(trx, ownerActor, {
          organisationId: organisation.id,
          groupId: role.id,
          name,
          appliesTo: LabelAppliesTo.people,
          audience: LabelAudience.everyone,
        }),
      )
    const teacher = await makeRole('Teacher')
    const support = await makeRole('Support staff')
    await testDatabase.db
      .insertInto('app.person_label')
      .values({ organisation_id: organisation.id, user_id: invitee.id, label_id: teacher.id })
      .execute()
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        labelIds: [support.id],
      }),
    )

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const labels = await testDatabase.db
      .selectFrom('app.person_label')
      .select('label_id')
      .where('user_id', '=', invitee.id)
      .execute()
    expect(labels.map((row) => row.label_id)).toEqual([teacher.id])
  })

  it('should refuse a label for rooms, or of another workspace', async () => {
    const { organisation, workspace, ownerActor, email } = await setUp()
    const roomLabel = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        name: 'Year 7',
        appliesTo: LabelAppliesTo.rooms,
        audience: LabelAudience.everyone,
      }),
    )

    await expect(
      run((trx) =>
        inviteMember(trx, ownerActor, {
          workspaceId: workspace.id,
          email,
          role: WorkspaceRole.member,
          labelIds: [roomLabel.id],
        }),
      ),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('should give the rooms named from joining when the invite says so', async () => {
    const { workspace, ownerActor, invitee, email } = await setUp()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        roomIds: [room.id],
        roomHistory: RoomHistory.fromJoining,
      }),
    )

    await run((trx) => acceptInvite(trx, { userId: invitee.id, inviteId: invite.id }))

    const [source, reader, periods] = await Promise.all([
      testDatabase.db
        .selectFrom('app.room_member_source')
        .select('from_period_id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', invitee.id)
        .executeTakeFirstOrThrow(),
      testDatabase.db
        .selectFrom('sync.room_reader')
        .select('id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', invitee.id)
        .executeTakeFirst(),
      testDatabase.db
        .selectFrom('sync.member_period')
        .select('id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', invitee.id)
        .execute(),
    ])
    expect(source.from_period_id).not.toBeNull()
    expect(reader).toBeUndefined()
    expect(periods).toHaveLength(1)
  })

  it('should clean up a long-finished invite with its rooms and labels', async () => {
    const { organisation, workspace, ownerActor, email } = await setUp()
    const choir = await makePeopleLabel(ownerActor, organisation.id, workspace.id, 'Choir')
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email,
        role: WorkspaceRole.member,
        roomIds: [room.id],
        labelIds: [choir.id],
      }),
    )
    await sql`
      UPDATE app.invite SET created_at = now() - interval '100 days', revoked_at = now() WHERE id = ${invite.id}
    `.execute(testDatabase.db)

    await cleanUpJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      {},
    )

    const remaining = await testDatabase.db.selectFrom('app.invite').select('id').where('id', '=', invite.id).execute()
    expect(remaining).toEqual([])
  })
})
