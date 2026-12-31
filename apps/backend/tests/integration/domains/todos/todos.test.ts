import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole, RoomRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomPostPermission } from '@jalwa/shared/rooms'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import forwardMessage from '../../../../src/domains/forwarding/forwardMessage.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import setMemberSuspended from '../../../../src/domains/members/setMemberSuspended.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import pinMessage from '../../../../src/domains/pins/pinMessage.ts'
import setReaction from '../../../../src/domains/reactions/setReaction.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import openRoom from '../../../../src/domains/rooms/openRoom.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import createTodo from '../../../../src/domains/todos/createTodo.ts'
import removeTodoResponse from '../../../../src/domains/todos/removeTodoResponse.ts'
import setTodoResponse from '../../../../src/domains/todos/setTodoResponse.ts'
import setTodoReview from '../../../../src/domains/todos/setTodoReview.ts'
import updateTodo from '../../../../src/domains/todos/updateTodo.ts'
import setAdminsHoldAll from '../../../../src/domains/workspaces/setAdminsHoldAll.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import ForwardNotAllowedError from '../../../../src/errors/ForwardNotAllowedError.ts'
import InvalidThreadError from '../../../../src/errors/InvalidThreadError.ts'
import NotAllowedError from '../../../../src/errors/NotAllowedError.ts'
import ParentMissingError from '../../../../src/errors/ParentMissingError.ts'
import PrivateThreadError from '../../../../src/errors/PrivateThreadError.ts'
import ThreadClosedError from '../../../../src/errors/ThreadClosedError.ts'
import NotHandedInError from '../../../../src/errors/NotHandedInError.ts'
import TodoClosedError from '../../../../src/errors/TodoClosedError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

/**
 * A room where Tess is a room admin who does not run the workspace, Sam and Tom are members, and Olly is in the
 * workspace but not the room. The owner runs the workspace.
 */
const setUp = async ({ postPermission = RoomPostPermission.everyone } = {}) => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addToWorkspace = () =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id })
  const [tessMember, samMember, tomMember, ollyMember] = await Promise.all([
    addToWorkspace(),
    addToWorkspace(),
    addToWorkspace(),
    addToWorkspace(),
  ])
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [tessMember.userId, samMember.userId, tomMember.userId],
    postPermission,
  })
  await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: tessMember.userId, admin: true }))

  const [tess, sam, tom, olly] = await Promise.all(
    [tessMember, samMember, tomMember, ollyMember].map((member) => loadActor(testDatabase.db, member.userId)),
  )
  if (!tess || !sam || !tom || !olly) throw new Error('Missing actor')

  const sendTask = async (
    actor: Actor,
    { chosenUserIds, needsHandIn }: { chosenUserIds?: string[]; needsHandIn?: boolean } = {},
  ) => {
    const message = await postTestMessage(testDatabase.db, actor, { roomId: room.id, content: 'Read chapter 3' })
    const todo = await run((trx) =>
      createTodo(trx, actor, { id: crypto.randomUUID(), messageId: message.id, chosenUserIds, needsHandIn }),
    )
    return { message, todo }
  }

  const reply = (actor: Actor, { threadId, threadUserId }: { threadId: string; threadUserId?: string | null }) =>
    postTestMessage(testDatabase.db, actor, { roomId: room.id, threadId, threadUserId })

  return { organisation, workspace, ownerActor, room, tess, sam, tom, olly, sendTask, reply }
}

const readRecipientIds = async (todoId: string) => {
  const rows = await testDatabase.db
    .selectFrom('sync.todo_recipient')
    .select('user_id')
    .where('todo_id', '=', todoId)
    .execute()
  return rows.map((row) => row.user_id).toSorted()
}

const respond = (actor: Actor, { todoId, threadUserId, submittedAt = new Date() }: RespondOptions) =>
  run((trx) =>
    setTodoResponse(trx, actor, {
      id: makeKeyedId('todo_response', todoId, threadUserId),
      todoId,
      threadUserId,
      submittedAt,
    }),
  )

type RespondOptions = { todoId: string; threadUserId: string; submittedAt?: Date }

describe('createTodo', () => {
  it('should refuse a member, who may not send tasks', async () => {
    const { room, sam } = await setUp()
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id })

    await expect(
      run((trx) => createTodo(trx, sam, { id: crypto.randomUUID(), messageId: message.id })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should ask everyone in the room who does not run it, and never the sender', async () => {
    const { tess, sam, tom, sendTask } = await setUp()

    const { todo } = await sendTask(tess)

    expect(await readRecipientIds(todo.id)).toEqual([sam.userId, tom.userId].toSorted())
  })

  it('should ask only the people it names who are in the room, its sender too when named', async () => {
    const { tess, sam, olly, sendTask } = await setUp()

    const { todo } = await sendTask(tess, { chosenUserIds: [sam.userId, olly.userId] })
    const { todo: withSender } = await sendTask(tess, { chosenUserIds: [sam.userId, tess.userId] })

    expect(await readRecipientIds(todo.id)).toEqual([sam.userId])
    expect(await readRecipientIds(withSender.id)).toEqual([sam.userId, tess.userId].toSorted())
    await expect(respond(tess, { todoId: withSender.id, threadUserId: tess.userId })).resolves.toBeUndefined()
  })

  it('should count the same task sent twice as one', async () => {
    const { tess, sendTask } = await setUp()
    const { message, todo } = await sendTask(tess)

    const replay = await run((trx) => createTodo(trx, tess, { id: todo.id, messageId: message.id }))

    expect(replay.id).toBe(todo.id)
  })
})

describe('who a task asks', () => {
  it('should ask someone who joins while it is open and can read it, but not someone added from when they join', async () => {
    const { organisation, workspace, ownerActor, room, tess, sendTask } = await setUp()
    const { todo } = await sendTask(tess)
    const [inFull, fromJoining] = await Promise.all([
      addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
      addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
    ])

    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [inFull.userId] }))
    await run((trx) =>
      addRoomMembers(trx, ownerActor, {
        roomId: room.id,
        userIds: [fromJoining.userId],
        history: RoomHistory.fromJoining,
      }),
    )

    const recipientIds = await readRecipientIds(todo.id)
    expect(recipientIds).toContain(inFull.userId)
    expect(recipientIds).not.toContain(fromJoining.userId)
  })

  it('should stop asking someone who leaves while it is open, and keep who a closed task asked', async () => {
    const { ownerActor, room, tess, sam, tom, sendTask } = await setUp()
    const open = await sendTask(tess)
    const closed = await sendTask(tess)
    await run((trx) => updateTodo(trx, tess, { todoId: closed.todo.id, close: true }))

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: sam.userId }))

    expect(await readRecipientIds(open.todo.id)).toEqual([tom.userId])
    expect(await readRecipientIds(closed.todo.id)).toEqual([sam.userId, tom.userId].toSorted())
  })
})

describe('private replies in a task thread', () => {
  it('should keep a reply private to the person it is about, with the sender on it', async () => {
    const { tess, sam, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)

    const answer = await reply(sam, { threadId: message.id, threadUserId: sam.userId })

    expect(answer.thread_user_id).toBe(sam.userId)
    expect(answer.todo_sender_id).toBe(tess.userId)
  })

  it('should refuse a reply in a task thread that names nobody, and one outside a task that names someone', async () => {
    const { tess, sam, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)
    const plain = await postTestMessage(testDatabase.db, tess, { roomId: message.room_id })

    await expect(reply(sam, { threadId: message.id })).rejects.toThrow(InvalidThreadError)
    await expect(reply(sam, { threadId: plain.id, threadUserId: sam.userId })).rejects.toThrow(InvalidThreadError)
  })

  it('should refuse a reply in a thread the task does not ask about, or written by someone else it asks', async () => {
    const { tess, sam, tom, olly, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess, { chosenUserIds: [sam.userId, tom.userId] })

    await expect(reply(tom, { threadId: message.id, threadUserId: sam.userId })).rejects.toThrow(ForbiddenError)
    await expect(reply(tess, { threadId: message.id, threadUserId: olly.userId })).rejects.toThrow(InvalidThreadError)
  })

  it('should let the sender and admins answer in anyone thread', async () => {
    const { ownerActor, tess, sam, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)

    await expect(reply(tess, { threadId: message.id, threadUserId: sam.userId })).resolves.toBeTruthy()
    await expect(reply(ownerActor, { threadId: message.id, threadUserId: sam.userId })).resolves.toBeTruthy()
  })

  it('should let a member reply in their own thread in a broadcast room', async () => {
    const { tess, sam, sendTask, reply } = await setUp({ postPermission: RoomPostPermission.admins })
    const { message } = await sendTask(tess)

    await expect(reply(sam, { threadId: message.id, threadUserId: sam.userId })).resolves.toBeTruthy()
  })

  it('should close the thread of someone who leaves the room, while they keep reading it', async () => {
    const { ownerActor, room, tess, sam, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)
    await reply(sam, { threadId: message.id, threadUserId: sam.userId })

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: sam.userId }))

    // An open task stops asking them, so their thread is no longer one it can be in
    await expect(reply(tess, { threadId: message.id, threadUserId: sam.userId })).rejects.toThrow(InvalidThreadError)
    const readers = await testDatabase.db
      .selectFrom('sync.thread_reader')
      .select('thread_user_id')
      .where('user_id', '=', sam.userId)
      .execute()
    expect(readers).toEqual([{ thread_user_id: sam.userId }])
  })

  it('should refuse a reaction to a private reply from someone who cannot read it', async () => {
    const { tess, sam, tom, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)
    const answer = await reply(sam, { threadId: message.id, threadUserId: sam.userId })

    await expect(
      run((trx) =>
        setReaction(trx, tom, {
          id: makeKeyedId('message_reaction', answer.id, tom.userId),
          messageId: answer.id,
          emoji: '👍',
          reactedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ParentMissingError)
  })

  it('should refuse pinning or forwarding a private reply', async () => {
    const { ownerActor, room, tess, sam, sendTask, reply } = await setUp()
    const { message } = await sendTask(tess)
    const answer = await reply(sam, { threadId: message.id, threadUserId: sam.userId })

    await expect(
      run((trx) => pinMessage(trx, ownerActor, { id: makeKeyedId('message_pin', answer.id), messageId: answer.id })),
    ).rejects.toThrow(PrivateThreadError)
    await expect(
      run((trx) =>
        forwardMessage(trx, sam, {
          forwardId: crypto.randomUUID(),
          messageId: crypto.randomUUID(),
          roomId: room.id,
          sourceMessageId: answer.id,
          clientCreatedAt: new Date(),
          attachmentIds: [],
        }),
      ),
    ).rejects.toThrow(ForwardNotAllowedError)
  })
})

describe('forwarding a task', () => {
  it('should refuse it, since its answers belong to the room it was sent in', async () => {
    const { workspace, ownerActor, tess, sendTask } = await setUp()
    const { message } = await sendTask(tess)
    const otherRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Staff' })

    await expect(
      run((trx) =>
        forwardMessage(trx, ownerActor, {
          forwardId: crypto.randomUUID(),
          messageId: crypto.randomUUID(),
          roomId: otherRoom.id,
          sourceMessageId: message.id,
          clientCreatedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ForwardNotAllowedError)
  })
})

describe('responses and reviews', () => {
  it('should mark a task done for the person, with the later time winning', async () => {
    const { tess, sam, sendTask } = await setUp()
    const { todo } = await sendTask(tess)
    const later = new Date(Date.now() - 1000)
    const earlier = new Date(Date.now() - 60 * 1000)

    await respond(sam, { todoId: todo.id, threadUserId: sam.userId, submittedAt: later })
    await respond(sam, { todoId: todo.id, threadUserId: sam.userId, submittedAt: earlier })

    const response = await testDatabase.db
      .selectFrom('sync.todo_response')
      .selectAll()
      .where('todo_id', '=', todo.id)
      .executeTakeFirstOrThrow()
    expect(response.submitted_at.getTime()).toBe(later.getTime())
    expect(response.todo_sender_id).toBe(tess.userId)
  })

  it('should refuse marking it done for someone else, or once it is closed', async () => {
    const { tess, sam, tom, sendTask } = await setUp()
    const { todo } = await sendTask(tess)

    await expect(respond(tom, { todoId: todo.id, threadUserId: sam.userId })).rejects.toThrow(ForbiddenError)

    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, close: true }))
    await expect(respond(sam, { todoId: todo.id, threadUserId: sam.userId })).rejects.toThrow(TodoClosedError)
  })

  it('should hand in a task that needs it only when they hand it in, and only once they have sent something', async () => {
    const { tess, sam, tom, sendTask, reply } = await setUp()
    const { message, todo } = await sendTask(tess, { needsHandIn: true })
    const readDoneIds = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.todo_response')
          .select('thread_user_id')
          .where('todo_id', '=', todo.id)
          .execute()
      ).map((row) => row.thread_user_id)

    await expect(respond(tom, { todoId: todo.id, threadUserId: tom.userId })).rejects.toThrow(NotHandedInError)
    // The sender answering in Tom's thread is not Tom sending his work
    await reply(tess, { threadId: message.id, threadUserId: tom.userId })
    await expect(respond(tom, { todoId: todo.id, threadUserId: tom.userId })).rejects.toThrow(NotHandedInError)
    // Sending work is not handing it in, so a chat in the thread never hands it in by mistake
    await reply(sam, { threadId: message.id, threadUserId: sam.userId })
    expect(await readDoneIds()).toEqual([])

    await respond(sam, { todoId: todo.id, threadUserId: sam.userId })

    expect(await readDoneIds()).toEqual([sam.userId])
  })

  it('should let a main account hand in for its linked account, and let a closed task take replies but not hand-ins', async () => {
    const { organisation, workspace, ownerActor, tess, sam, tom, sendTask, reply } = await setUp()
    const parent = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, { workspaceId: workspace.id, linkedUserId: sam.userId, mainUserId: parent.userId }),
    )
    const parentActor = await loadActor(testDatabase.db, parent.userId)
    const { message, todo } = await sendTask(tess, { needsHandIn: true })
    const readDoneIds = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.todo_response')
          .select('thread_user_id')
          .where('todo_id', '=', todo.id)
          .execute()
      ).map((row) => row.thread_user_id)

    // The work sent from Sam's main account counts as Sam's
    await reply(parentActor, { threadId: message.id, threadUserId: sam.userId })
    expect(await readDoneIds()).toEqual([])
    await respond(parentActor, { todoId: todo.id, threadUserId: sam.userId })
    expect(await readDoneIds()).toEqual([sam.userId])

    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, close: true }))
    await reply(tom, { threadId: message.id, threadUserId: tom.userId })
    await expect(respond(tom, { todoId: todo.id, threadUserId: tom.userId })).rejects.toThrow(TodoClosedError)
    expect(await readDoneIds()).toEqual([sam.userId])
  })

  it('should let a main account mark it done for its linked account', async () => {
    const { organisation, workspace, ownerActor, tess, sam, sendTask } = await setUp()
    const parent = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, { workspaceId: workspace.id, linkedUserId: sam.userId, mainUserId: parent.userId }),
    )
    const { todo } = await sendTask(tess)
    const parentActor = await loadActor(testDatabase.db, parent.userId)

    await respond(parentActor, { todoId: todo.id, threadUserId: sam.userId })

    expect(await readRecipientIds(todo.id)).not.toContain(parent.userId)
    const reader = await testDatabase.db
      .selectFrom('sync.thread_reader')
      .select('id')
      .where('user_id', '=', parent.userId)
      .where('thread_user_id', '=', sam.userId)
      .executeTakeFirst()
    expect(reader).toBeDefined()
  })

  it('should let the sender review a response, and refuse a review with nothing to review or from a member', async () => {
    const { tess, sam, tom, sendTask } = await setUp()
    const { todo } = await sendTask(tess)
    const review = (actor: Actor, threadUserId: string) =>
      run((trx) =>
        setTodoReview(trx, actor, {
          id: makeKeyedId('todo_review', todo.id, threadUserId),
          todoId: todo.id,
          threadUserId,
          verdict: TodoReviewVerdict.returned,
          reviewedAt: new Date(),
        }),
      )

    await expect(review(tess, sam.userId)).rejects.toThrow(NotAllowedError)
    await respond(sam, { todoId: todo.id, threadUserId: sam.userId })
    await expect(review(tom, sam.userId)).rejects.toThrow(ForbiddenError)
    await review(tess, sam.userId)

    const row = await testDatabase.db
      .selectFrom('sync.todo_review')
      .select('verdict')
      .where('todo_id', '=', todo.id)
      .executeTakeFirstOrThrow()
    expect(row.verdict).toBe(TodoReviewVerdict.returned)
  })

  it('should log a new due date, a review, a response taken back and a close, once each', async () => {
    const { tess, sam, sendTask } = await setUp()
    const { todo } = await sendTask(tess)
    const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000) // a day
    const responseId = makeKeyedId('todo_response', todo.id, sam.userId)

    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, dueAt }))
    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, dueAt }))
    await respond(sam, { todoId: todo.id, threadUserId: sam.userId })
    await run((trx) =>
      setTodoReview(trx, tess, {
        id: makeKeyedId('todo_review', todo.id, sam.userId),
        todoId: todo.id,
        threadUserId: sam.userId,
        verdict: TodoReviewVerdict.returned,
        reviewedAt: new Date(),
      }),
    )
    await run((trx) => removeTodoResponse(trx, sam, { id: responseId }))
    await run((trx) => removeTodoResponse(trx, sam, { id: responseId }))
    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, close: true }))

    expect(await readAuditEvents(testDatabase.db, todo.id)).toMatchObject([
      { action: 'todo.set_due', actor_user_id: tess.userId, details: { from: null, to: dueAt.toISOString() } },
      { action: 'todo.close', actor_user_id: tess.userId },
    ])
    const aboutSam = await readAuditEvents(testDatabase.db, sam.userId)
    expect(aboutSam.filter((event) => event.action.startsWith('todo.'))).toMatchObject([
      { action: 'todo.review', actor_user_id: tess.userId, details: { todoId: todo.id, verdict: 'returned' } },
      { action: 'todo.remove_response', actor_user_id: sam.userId, details: { todoId: todo.id } },
    ])
  })

  it('should remove the task with everything about it when its message is deleted', async () => {
    const { tess, sam, sendTask } = await setUp()
    const { message, todo } = await sendTask(tess)
    await respond(sam, { todoId: todo.id, threadUserId: sam.userId })

    await run((trx) => deleteMessage(trx, tess, { messageId: message.id }))

    const [todos, recipients, responses] = await Promise.all([
      testDatabase.db.selectFrom('sync.todo').select('id').where('id', '=', todo.id).execute(),
      testDatabase.db.selectFrom('sync.todo_recipient').select('id').where('todo_id', '=', todo.id).execute(),
      testDatabase.db.selectFrom('sync.todo_response').select('id').where('todo_id', '=', todo.id).execute(),
    ])
    expect([todos, recipients, responses]).toEqual([[], [], []])
  })
})

describe('who reads task threads', () => {
  it('should give room admins one room row, even when they sent a task, and nobody who runs the workspace', async () => {
    const { ownerActor, room, tess, sendTask } = await setUp()
    await sendTask(tess)
    await sendTask(ownerActor)

    const [adminRooms, senderRooms] = await Promise.all([
      testDatabase.db.selectFrom('sync.admin_room').select('user_id').where('room_id', '=', room.id).execute(),
      testDatabase.db.selectFrom('sync.task_sender_room').select('user_id').where('room_id', '=', room.id).execute(),
    ])
    expect(adminRooms).toEqual([{ user_id: tess.userId }])
    expect(senderRooms).toEqual([])
  })

  it('should give no sender row to an admin who opened the room and then sent a task in it as a member', async () => {
    const { organisation, workspace, ownerActor, room, sendTask } = await setUp()
    const { userId: adaId } = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await run((trx) => setAdminsHoldAll(trx, ownerActor, { workspaceId: workspace.id, holdAll: false }))
    await run(async (trx) => openRoom(trx, await loadActor(trx, adaId), { roomId: room.id }))
    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [adaId] }))

    await sendTask(await loadActor(testDatabase.db, adaId))

    const [adaRole, adminRooms, senderRooms] = await Promise.all([
      testDatabase.db
        .selectFrom('sync.room_member')
        .select('role')
        .where('room_id', '=', room.id)
        .where('user_id', '=', adaId)
        .executeTakeFirstOrThrow(),
      testDatabase.db.selectFrom('sync.admin_room').select('user_id').where('room_id', '=', room.id).execute(),
      testDatabase.db.selectFrom('sync.task_sender_room').select('user_id').where('room_id', '=', room.id).execute(),
    ])
    expect(adaRole.role).toBe(RoomRole.member)
    expect(adminRooms).toContainEqual({ user_id: adaId })
    expect(senderRooms).toEqual([])
  })

  it('should give a sender who is no longer a room admin a sender row, ended when they leave the room', async () => {
    const { ownerActor, room, tess, sendTask } = await setUp()
    await sendTask(tess)
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: tess.userId, admin: false }))
    const readSenderRooms = () =>
      testDatabase.db.selectFrom('sync.task_sender_room').select('user_id').where('room_id', '=', room.id).execute()
    expect(await readSenderRooms()).toEqual([{ user_id: tess.userId }])

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: tess.userId }))

    expect(await readSenderRooms()).toEqual([])
  })

  it('should end a person thread rows when they are suspended', async () => {
    const { organisation, ownerActor, sam } = await setUp()

    await run((trx) =>
      setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: sam.userId, suspended: true }),
    )

    const readers = await testDatabase.db
      .selectFrom('sync.thread_reader')
      .select('id')
      .where('user_id', '=', sam.userId)
      .execute()
    expect(readers).toEqual([])
  })

  it('should refuse a reply in the thread of someone who left, after a closed task kept them', async () => {
    const { ownerActor, room, tess, sam, sendTask, reply } = await setUp()
    const { message, todo } = await sendTask(tess)
    await run((trx) => updateTodo(trx, tess, { todoId: todo.id, close: true }))

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: sam.userId }))

    await expect(reply(tess, { threadId: message.id, threadUserId: sam.userId })).rejects.toThrow(ThreadClosedError)
  })
})
