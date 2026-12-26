import { hash } from '@node-rs/argon2'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { AttachmentKind } from '@jalwa/shared/messages'
import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { BuiltInRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../../src/database/types.ts'
import projectUserProfile from '../../src/domains/accounts/projectUserProfile.ts'
import addAttachment from '../../src/domains/files/addAttachment.ts'
import requestFileUpload from '../../src/domains/files/requestFileUpload.ts'
import forwardMessage from '../../src/domains/forwarding/forwardMessage.ts'
import createLabel from '../../src/domains/labels/createLabel.ts'
import createLabelGroup from '../../src/domains/labels/createLabelGroup.ts'
import setDefaultGrouping from '../../src/domains/labels/setDefaultGrouping.ts'
import setPersonLabels from '../../src/domains/labels/setPersonLabels.ts'
import setRoomLabels from '../../src/domains/labels/setRoomLabels.ts'
import createManagedAccount from '../../src/domains/members/createManagedAccount.ts'
import inviteMember from '../../src/domains/members/inviteMember.ts'
import builtInRoleId from '../../src/domains/roles/builtInRoleId.ts'
import joinWorkspace from '../../src/domains/members/joinWorkspace.ts'
import linkAccount from '../../src/domains/members/linkAccount.ts'
import setMemberSuspended from '../../src/domains/members/setMemberSuspended.ts'
import deleteMessage from '../../src/domains/messages/deleteMessage.ts'
import editMessage from '../../src/domains/messages/editMessage.ts'
import postMessage, { type PostMessage } from '../../src/domains/messages/postMessage.ts'
import createOrganisation from '../../src/domains/organisations/createOrganisation.ts'
import refreshWorkspaceAccess from '../../src/domains/workspaces/refreshWorkspaceAccess.ts'
import pinMessage from '../../src/domains/pins/pinMessage.ts'
import createCalendarEvent from '../../src/domains/calendarEvents/createCalendarEvent.ts'
import castVote from '../../src/domains/polls/castVote.ts'
import closePoll from '../../src/domains/polls/closePoll.ts'
import createPoll from '../../src/domains/polls/createPoll.ts'
import saveMessage from '../../src/domains/preferences/saveMessage.ts'
import setRoomPreference from '../../src/domains/preferences/setRoomPreference.ts'
import setUserPreference from '../../src/domains/preferences/setUserPreference.ts'
import setReaction from '../../src/domains/reactions/setReaction.ts'
import setReadCursor, { makeReadCursorId } from '../../src/domains/reading/setReadCursor.ts'
import createRoom from '../../src/domains/rooms/createRoom.ts'
import setRoomAdmin from '../../src/domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../src/domains/rooms/updateRoom.ts'
import hidePerson from '../../src/domains/safety/hidePerson.ts'
import scheduleMessage from '../../src/domains/scheduling/scheduleMessage.ts'
import openSupportConversation from '../../src/domains/support/openSupportConversation.ts'
import reportMessage from '../../src/domains/support/reportMessage.ts'
import createTodo from '../../src/domains/todos/createTodo.ts'
import setTodoResponse from '../../src/domains/todos/setTodoResponse.ts'
import setTodoReview from '../../src/domains/todos/setTodoReview.ts'
import updateTodo from '../../src/domains/todos/updateTodo.ts'
import createWorkspace from '../../src/domains/workspaces/createWorkspace.ts'
import type { FileStorage } from '../../src/infra/storage/FileStorage.ts'
import loadActor from '../../src/permissions/loadActor.ts'
import { SAMPLE_IMAGE, SAMPLE_PDF, SAMPLE_VOICE_NOTE } from './sampleFiles.ts'

// Every managed account signs in with this password, with the organisation's handle and its username
export const E2E_PASSWORD = 'jalwa-e2e-password'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Seeds one school with every kind of person and something for every feature the app has, so end-to-end tests can
 * sign in as anyone and find what they test. Writes through the same actions the app's requests use, so every synced
 * row and projection is as real use would leave it. Run it on an empty database: see resetDatabase.
 *
 * Email accounts sign in with a code from Mailpit. Managed accounts sign in with the `greenfield` handle, their
 * username and E2E_PASSWORD.
 */
const seedE2eData = async (db: Kysely<Database>, storage: FileStorage) => {
  const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) => db.transaction().execute(action)
  // Loaded fresh each time, since what someone may do changes as they join rooms and workspaces
  const as = (trx: Transaction<Database>, userId: string) => loadActor(trx, userId)

  const createUser = (email: string, name: string) =>
    run(async (trx) => {
      const user = await trx.insertInto('app.user').values({ email, name }).returning('id').executeTakeFirstOrThrow()
      await projectUserProfile(trx, user.id)
      return user.id
    })

  // People

  const olivia = await createUser('owner@jalwa.test', 'Olivia Owen')
  const adam = await createUser('admin@jalwa.test', 'Adam Adeyemi')
  const tara = await createUser('teacher@jalwa.test', 'Tara Thompson')
  const priya = await createUser('parent@jalwa.test', 'Priya Khan')
  const mo = await createUser('member@jalwa.test', 'Mo Rahman')
  const gina = await createUser('guest@jalwa.test', 'Gina Garcia')
  const sid = await createUser('suspended@jalwa.test', 'Sid Shah')
  const tom = await createUser('twoschools@jalwa.test', 'Tom Taylor')
  const rita = await createUser('riverside-owner@jalwa.test', 'Rita Reid')
  // A manager: runs the rooms she's in, and sees only the people in them, and the owners
  const hana = await createUser('manager@jalwa.test', 'Hana Hughes')

  const { organisation, workspace: north } = await run((trx) =>
    createOrganisation(trx, {
      ownerUserId: olivia,
      name: 'Greenfield School',
      handle: 'greenfield',
      workspace: { name: 'North', timeZone: 'Europe/London' },
    }),
  )
  const south = await run(async (trx) =>
    createWorkspace(trx, await as(trx, olivia), {
      organisationId: organisation.id,
      name: 'South',
      timeZone: 'Europe/London',
    }),
  )

  const join = (
    userId: string,
    role = WorkspaceRole.member,
    { workspaceId = north.id, expiresAt = null as Date | null } = {},
  ) =>
    run((trx) =>
      joinWorkspace(trx, {
        organisationId: organisation.id,
        workspaceId,
        userId,
        role,
        expiresAt,
        roomIds: [],
        addedByUserId: olivia,
      }),
    )
  await join(adam, WorkspaceRole.admin)
  await join(hana)
  await run(async (trx) => {
    await trx
      .updateTable('sync.workspace_member')
      .set({ role_id: builtInRoleId(organisation.id, BuiltInRole.manager) })
      .where('workspace_id', '=', north.id)
      .where('user_id', '=', hana)
      .execute()
    await refreshWorkspaceAccess(trx, { workspaceId: north.id, userIds: [hana] })
  })
  for (const userId of [tara, priya, mo, sid, tom]) await join(userId)
  await join(gina, WorkspaceRole.member, { expiresAt: new Date(Date.now() + 30 * DAY_MS) })
  await join(tom, WorkspaceRole.member, { workspaceId: south.id })

  // Maya still has her slip's password, so she chooses her own when she first signs in
  const createPupil = (name: string, username: string, { mustChangePassword = false } = {}) =>
    run(async (trx) => {
      const { userId } = await createManagedAccount(trx, await as(trx, adam), { workspaceId: north.id, name, username })
      // Known, so tests can sign in. The real password is random and shown once.
      await trx
        .updateTable('app.password_credential')
        .set({ password_hash: await hash(E2E_PASSWORD), must_change: mustChangePassword })
        .where('user_id', '=', userId)
        .execute()
      return userId
    })
  const ali = await createPupil('Ali Khan', 'ali')
  const maya = await createPupil('Maya Khan', 'maya', { mustChangePassword: true })
  const sam = await createPupil('Sam Patel', 'sam')
  for (const child of [ali, maya]) {
    await run(async (trx) =>
      linkAccount(trx, await as(trx, adam), { workspaceId: north.id, linkedUserId: child, mainUserId: priya }),
    )
  }

  // Labels

  const asAdmin = <Result>(
    action: (trx: Transaction<Database>, actor: Awaited<ReturnType<typeof as>>) => Promise<Result>,
  ) => run(async (trx) => action(trx, await as(trx, adam)))
  const labelScope = { organisationId: organisation.id, workspaceId: north.id }
  const group = (appliesTo: LabelAppliesTo, name: string, selection: LabelSelection) =>
    asAdmin((trx, actor) => createLabelGroup(trx, actor, { ...labelScope, appliesTo, name, selection }))
  const label = (
    groupId: string | null,
    appliesTo: LabelAppliesTo,
    name: string,
    color: string,
    audience = LabelAudience.everyone,
  ) =>
    asAdmin((trx, actor) =>
      createLabel(trx, actor, { ...labelScope, groupId, appliesTo, name, color, audience, shownBesideName: true }),
    )

  const roleGroup = await group(LabelAppliesTo.people, 'Role', LabelSelection.one)
  const teacherLabel = await label(roleGroup.id, LabelAppliesTo.people, 'Teacher', '#2563eb')
  const parentLabel = await label(roleGroup.id, LabelAppliesTo.people, 'Parent', '#16a34a')
  const pupilLabel = await label(roleGroup.id, LabelAppliesTo.people, 'Pupil', '#f59e0b')
  // Only admins see it, so a member's device never holds it
  const followUpLabel = await label(null, LabelAppliesTo.people, 'Needs follow-up', '#dc2626', LabelAudience.admins)
  const yearGroup = await group(LabelAppliesTo.rooms, 'Year', LabelSelection.one)
  const year7Label = await label(yearGroup.id, LabelAppliesTo.rooms, '📚 Year 7', '#7c3aed')
  const year8Label = await label(yearGroup.id, LabelAppliesTo.rooms, '📚 Year 8', '#db2777')
  const kindGroup = await group(LabelAppliesTo.rooms, 'Kind', LabelSelection.many)
  const clubsLabel = await label(kindGroup.id, LabelAppliesTo.rooms, '⚽ Clubs', '#0891b2')
  const staffLabel = await label(kindGroup.id, LabelAppliesTo.rooms, '🏫 Staff', '#4b5563')

  const personLabels: [string, string[]][] = [
    [tara, [teacherLabel.id]],
    [priya, [parentLabel.id]],
    [ali, [pupilLabel.id]],
    [maya, [pupilLabel.id]],
    [sam, [pupilLabel.id, followUpLabel.id]],
  ]
  for (const [userId, labelIds] of personLabels) {
    await asAdmin((trx, actor) => setPersonLabels(trx, actor, { workspaceId: north.id, userId, labelIds }))
  }
  await asAdmin((trx, actor) => setDefaultGrouping(trx, actor, { workspaceId: north.id, groupIds: [yearGroup.id] }))

  // Rooms

  const room = (
    name: string,
    memberUserIds: string[],
    labelIds: string[],
    extra: Partial<Parameters<typeof createRoom>[2]> = {},
  ) =>
    asAdmin(async (trx, actor) => {
      const created = await createRoom(trx, actor, {
        workspaceId: north.id,
        name,
        postPermission: RoomPostPermission.everyone,
        audience: RoomAudience.selected,
        memberUserIds,
        ...extra,
      })
      await setRoomLabels(trx, actor, { roomId: created.id, labelIds })
      return created
    })
  const wholeSchool = await room('Whole school', [], [], {
    audience: RoomAudience.workspace,
    description: 'News for everyone in North',
  })
  const staffRoom = await room('Staff room', [tara], [staffLabel.id])
  const parents7b = await room('7B Parents', [tara, priya], [year7Label.id], {
    postPermission: RoomPostPermission.admins,
    description: 'Announcements for 7B families',
  })
  const science7b = await room('7B Science', [tara, ali, maya, sam, mo], [year7Label.id])
  const football = await room('Football club', [tara, mo, sam, gina, sid], [clubsLabel.id], { autoDeleteHours: 7 * 24 })
  const trip8 = await room('Year 8 trip', [tara, mo, hana], [year8Label.id], {
    deleteAt: new Date(Date.now() + 14 * DAY_MS),
  })
  for (const roomId of [parents7b.id, science7b.id, football.id, trip8.id]) {
    await asAdmin((trx, actor) => setRoomAdmin(trx, actor, { roomId, userId: tara, admin: true }))
  }
  // Families in 7B Parents don't see each other, only its admins
  await asAdmin((trx, actor) => updateRoom(trx, actor, { roomId: parents7b.id, membersHidden: true }))
  const southStaff = await run(async (trx) =>
    createRoom(trx, await as(trx, olivia), {
      workspaceId: south.id,
      name: 'South staff',
      postPermission: RoomPostPermission.everyone,
      audience: RoomAudience.selected,
      memberUserIds: [tom],
    }),
  )

  // Messages, written about two hours apart over the last three days, so the newest are from the last few hours. One
  // that would land in the future is written now instead.
  // shortcut: the 1.9-hour step fits about 38 messages, so change it when adding or removing many

  let clock = Date.now() - 3 * DAY_MS
  const tick = () => {
    clock += 1.9 * HOUR_MS
    return new Date(Math.min(clock, Date.now()))
  }
  const post = (userId: string, roomId: string, content: string, extra: Partial<PostMessage> = {}) => {
    const clientCreatedAt = tick()
    return run(async (trx) =>
      postMessage(trx, await as(trx, userId), { id: crypto.randomUUID(), roomId, content, clientCreatedAt, ...extra }),
    )
  }
  const attach = (
    userId: string,
    messageId: string,
    file: { body: Buffer; contentType: string },
    extra: Pick<Parameters<typeof addAttachment>[3], 'kind' | 'name'> & Partial<Parameters<typeof addAttachment>[3]>,
  ) =>
    run(async (trx) => {
      const actor = await as(trx, userId)
      const fileId = crypto.randomUUID()
      const uploadUrl = await requestFileUpload(trx, actor, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: file.contentType,
        sizeBytes: file.body.length,
      })
      const response = await fetch(uploadUrl.uploadUrl, {
        method: 'PUT',
        body: file.body,
        headers: { 'content-type': file.contentType },
      })
      if (!response.ok) throw new Error(`Uploading a sample file failed with ${response.status}`)
      return addAttachment(trx, actor, storage, {
        id: crypto.randomUUID(),
        messageId,
        storedFileId: fileId,
        position: 0,
        ...extra,
      })
    })
  const react = (userId: string, messageId: string, emoji: string) =>
    run(async (trx) =>
      setReaction(trx, await as(trx, userId), {
        id: makeKeyedId('message_reaction', messageId, userId),
        messageId,
        emoji,
        reactedAt: new Date(),
      }),
    )
  const task = (messageId: string, extra: { dueAt?: Date; needsHandIn?: boolean; chosenUserIds?: string[] } = {}) =>
    run(async (trx) => createTodo(trx, await as(trx, tara), { id: crypto.randomUUID(), messageId, ...extra }))
  const markDone = (userId: string, todoId: string, threadUserId = userId) =>
    run(async (trx) =>
      setTodoResponse(trx, await as(trx, userId), {
        id: makeKeyedId('todo_response', todoId, threadUserId),
        todoId,
        threadUserId,
        submittedAt: new Date(),
      }),
    )
  const review = (todoId: string, threadUserId: string, verdict: TodoReviewVerdict) =>
    run(async (trx) =>
      setTodoReview(trx, await as(trx, tara), {
        id: makeKeyedId('todo_review', todoId, threadUserId),
        todoId,
        threadUserId,
        verdict,
        reviewedAt: new Date(),
      }),
    )

  // Whole school: group mentions and a forward
  await post(olivia, wholeSchool.id, 'Welcome back, everyone! 🎉')
  const closesEarly = await post(adam, wholeSchool.id, `${MENTION_ALL} School closes early on *Friday* at 1pm.`)

  // Staff room
  const staffNote = await post(tara, staffRoom.id, 'The staff meeting has moved to Thursday.')
  await post(adam, staffRoom.id, 'Thanks, I will update the calendar.', { replyToMessageId: staffNote.id })

  // 7B Parents: a broadcast room, where only Tara and admins post
  await post(tara, parents7b.id, `${MENTION_IMPORTANT} Trip forms are due back by *Friday*.`)
  const coach = await post(tara, parents7b.id, 'The coach leaves at 8:00 from the main gate.')
  await run(async (trx) =>
    pinMessage(trx, await as(trx, tara), { id: makeKeyedId('message_pin', coach.id), messageId: coach.id }),
  )
  await run(async (trx) =>
    forwardMessage(trx, await as(trx, adam), {
      messageId: crypto.randomUUID(),
      forwardId: crypto.randomUUID(),
      sourceMessageId: coach.id,
      roomId: staffRoom.id,
      clientCreatedAt: tick(),
    }),
  )
  // An @important message for staff to acknowledge
  await post(adam, staffRoom.id, `${MENTION_IMPORTANT} Fire drill on Wednesday at 10am. Please read the new plan.`)

  // 7B Science: everything a busy class room has
  const welcome = await post(tara, science7b.id, 'Welcome to *7B Science*! Homework comes here as tasks. #welcome')
  const thanks = await post(mo, science7b.id, 'Thanks, Ms Thompson 👋')
  await react(ali, thanks.id, '👍')
  await react(maya, thanks.id, '❤️')
  await react(tara, welcome.id, '🎉')

  const closedTaskMessage = await post(tara, science7b.id, 'Return the signed trip form')
  const closedTask = await task(closedTaskMessage.id, { dueAt: new Date(Date.now() - 2 * DAY_MS) })
  await markDone(maya, closedTask.id)
  await run(async (trx) => updateTodo(trx, await as(trx, tara), { todoId: closedTask.id, close: true }))

  const goggles = await post(tara, science7b.id, 'Bring your goggles on _Friday_')
  const gogglesTask = await task(goggles.id, { dueAt: new Date(Date.now() + 2 * DAY_MS) })
  await markDone(mo, gogglesTask.id)
  // A parent marks it done for their child
  await markDone(priya, gogglesTask.id, ali)

  const chapter = await post(tara, science7b.id, 'Read chapter 3 and note three facts')
  // Asks the pupils only, so Mo is not asked
  const chapterTask = await task(chapter.id, { dueAt: new Date(Date.now() - DAY_MS), chosenUserIds: [ali, maya, sam] })
  await markDone(maya, chapterTask.id)

  const volcano = await post(tara, science7b.id, 'Hand in your volcano diagram as a photo')
  const volcanoTask = await task(volcano.id, { dueAt: new Date(Date.now() + 5 * DAY_MS), needsHandIn: true })
  const inThread = (userId: string) => ({ threadId: volcano.id, threadUserId: userId })
  const aliHandIn = await post(ali, science7b.id, 'Here is my diagram', inThread(ali))
  await attach(ali, aliHandIn.id, SAMPLE_IMAGE, {
    kind: AttachmentKind.image,
    name: 'volcano.png',
    width: 1600,
    height: 1200,
    thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
  })
  // Sending work is not handing it in, so each pupil hands in after sending theirs
  await markDone(ali, volcanoTask.id)
  await review(volcanoTask.id, ali, TodoReviewVerdict.approved)
  await post(sam, science7b.id, 'I drew it but forgot the labels', inThread(sam))
  await markDone(sam, volcanoTask.id)
  await review(volcanoTask.id, sam, TodoReviewVerdict.returned)
  await post(tara, science7b.id, 'Please add the labels and send it again', inThread(sam))

  const pollMessage = await post(tara, science7b.id, '')
  const poll = await run(async (trx) =>
    createPoll(trx, await as(trx, tara), {
      id: crypto.randomUUID(),
      messageId: pollMessage.id,
      question: 'Which day suits the lab visit?',
      options: [
        { id: 'monday', text: 'Monday' },
        { id: 'wednesday', text: 'Wednesday' },
        { id: 'friday', text: 'Friday' },
      ],
      allowsMultiple: false,
    }),
  )
  for (const [userId, optionId] of [
    [ali, 'monday'],
    [mo, 'wednesday'],
    [maya, 'wednesday'],
  ] as const) {
    await run(async (trx) =>
      castVote(trx, await as(trx, userId), {
        id: makeKeyedId('poll_vote', poll.id, userId),
        pollId: poll.id,
        optionIds: [optionId],
        votedAt: new Date(),
      }),
    )
  }

  const question = await post(sam, science7b.id, 'Can someone explain question 2?')
  await post(tara, science7b.id, 'Look at page 14, ~not 12~', { threadId: question.id })
  const lastReply = await post(mo, science7b.id, 'That helped, thanks!', { threadId: question.id })
  await post(tara, science7b.id, 'It is all about `density`.\n> Mass divided by volume', {
    replyToMessageId: question.id,
  })

  const voiceNote = await post(mo, science7b.id, '')
  await attach(mo, voiceNote.id, SAMPLE_VOICE_NOTE, {
    kind: AttachmentKind.audio,
    name: 'voice-note.wav',
    durationMs: SAMPLE_VOICE_NOTE.durationMs,
    waveform: [12, 40, 90, 160, 220, 180, 120, 60, 30, 80, 140, 200, 150, 90, 40, 10],
  })
  const rules = await post(tara, science7b.id, 'Lab safety rules for this term')
  await attach(tara, rules.id, SAMPLE_PDF, { kind: AttachmentKind.file, name: 'lab-safety.pdf' })
  await run(async (trx) =>
    pinMessage(trx, await as(trx, tara), { id: makeKeyedId('message_pin', rules.id), messageId: rules.id }),
  )

  const forgot = await post(sam, science7b.id, 'I forgot my book')
  await run(async (trx) =>
    editMessage(trx, await as(trx, sam), {
      messageId: forgot.id,
      content: 'I forgot my book, sorry',
      editedAt: new Date(),
      editBaseAt: null,
    }),
  )
  const wrongRoom = await post(sam, science7b.id, 'oops, wrong room')
  await run(async (trx) => deleteMessage(trx, await as(trx, sam), { messageId: wrongRoom.id }))

  const lastRead7b = await post(tara, science7b.id, 'See https://example.com/volcanoes for good pictures #volcano')
  const mention = await post(tara, science7b.id, `<@${mo}> could you bring the spare goggles?`)
  await post(ali, science7b.id, 'I can help too')

  // Football club: auto-delete, a guest, a hidden person and a report
  await post(gina, football.id, 'Is training still on tonight?')
  const training = await post(mo, football.id, 'Yes! 4pm on the top field')
  const practiceMessage = await post(tara, football.id, '')
  const practice = await run(async (trx) =>
    createPoll(trx, await as(trx, tara), {
      id: crypto.randomUUID(),
      messageId: practiceMessage.id,
      question: 'What should we practise?',
      options: [
        { id: 'passing', text: 'Passing' },
        { id: 'shooting', text: 'Shooting' },
        { id: 'defending', text: 'Defending' },
      ],
      allowsMultiple: true,
    }),
  )
  await run(async (trx) =>
    castVote(trx, await as(trx, mo), {
      id: makeKeyedId('poll_vote', practice.id, mo),
      pollId: practice.id,
      optionIds: ['passing', 'shooting'],
      votedAt: new Date(),
    }),
  )
  await run(async (trx) => closePoll(trx, await as(trx, tara), { pollId: practice.id }))
  const cones = await post(sam, football.id, `<@${gina}> bring the cones, slowcoach`)
  await run(async (trx) =>
    reportMessage(trx, await as(trx, mo), { messageId: cones.id, note: 'Not a kind thing to say' }),
  )

  // A report about someone who runs the workspace goes to the owners instead of the admins
  await run(async (trx) =>
    reportMessage(trx, await as(trx, priya), { messageId: closesEarly.id, note: 'This was sent too late to plan for' }),
  )

  // Year 8 trip: a room that deletes itself on a date, with an event before it
  const briefing = await post(tara, trip8.id, '')
  const briefingStartsAt = new Date(new Date(Date.now() + 3 * DAY_MS).setHours(18, 0, 0, 0))
  await run(async (trx) =>
    createCalendarEvent(trx, await as(trx, tara), {
      id: crypto.randomUUID(),
      messageId: briefing.id,
      title: 'Trip briefing for parents',
      location: 'School hall',
      startsAt: briefingStartsAt,
      endsAt: new Date(briefingStartsAt.getTime() + 60 * 60 * 1000),
      reminderMinutes: [1440, 60],
      remindsEveryone: true,
    }),
  )
  // A poll that asks everyone in the room to vote, reminding those who haven't
  const tripPollMessage = await post(tara, trip8.id, '')
  await run(async (trx) =>
    createPoll(trx, await as(trx, tara), {
      id: crypto.randomUUID(),
      messageId: tripPollMessage.id,
      question: 'Can you come on the trip?',
      options: [
        { id: 'yes', text: 'Yes' },
        { id: 'no', text: 'No' },
      ],
      allowsMultiple: false,
      closesAt: new Date(Date.now() + 5 * DAY_MS),
      asksVotes: true,
    }),
  )
  await post(tara, trip8.id, 'Trip details are coming soon.')

  // South and another organisation, for switching workspaces and organisations
  await post(tom, southStaff.id, 'Hello from South!')
  const { organisation: riverside, workspace: riversideMain } = await run((trx) =>
    createOrganisation(trx, {
      ownerUserId: rita,
      name: 'Riverside Academy',
      handle: 'riverside',
      workspace: { name: 'Main', timeZone: 'Europe/London' },
    }),
  )
  await run((trx) =>
    joinWorkspace(trx, {
      organisationId: riverside.id,
      workspaceId: riversideMain.id,
      userId: tom,
      role: WorkspaceRole.member,
      expiresAt: null,
      roomIds: [],
      addedByUserId: rita,
    }),
  )
  const riversideParents = await run(async (trx) =>
    createRoom(trx, await as(trx, rita), {
      workspaceId: riversideMain.id,
      name: 'Riverside parents',
      postPermission: RoomPostPermission.everyone,
      audience: RoomAudience.selected,
      memberUserIds: [tom],
    }),
  )
  await post(rita, riversideParents.id, 'Parents evening is on Tuesday.')

  // Support: one answered, one waiting
  const moSupport = await run(async (trx) => openSupportConversation(trx, await as(trx, mo), { workspaceId: north.id }))
  await post(mo, moSupport.id, 'I cannot find the Year 8 trip room')
  await post(adam, moSupport.id, 'It is hidden in your list. Look under "Show hidden".')
  const priyaSupport = await run(async (trx) =>
    openSupportConversation(trx, await as(trx, priya), { workspaceId: north.id }),
  )
  await post(priya, priyaSupport.id, 'How do I add my children to my phone?')

  // Scheduled messages
  for (const [userId, roomId, content, inDays] of [
    [tara, science7b.id, 'Reminder: goggles tomorrow!', 1],
    [mo, football.id, 'Who is coming on Saturday?', 2],
  ] as const) {
    await run(async (trx) =>
      scheduleMessage(trx, await as(trx, userId), {
        id: crypto.randomUUID(),
        roomId,
        content,
        sendAt: new Date(Date.now() + inDays * DAY_MS),
      }),
    )
  }

  // Everyone has read everything, then Mo and Priya are left with some unread
  const members = await db
    .selectFrom('sync.room_member')
    .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
    .select(['sync.room_member.room_id', 'sync.room_member.user_id', 'app.room.last_seq'])
    .execute()
  const read = (userId: string, roomId: string, readSeq: number, threadId: string | null = null) =>
    run(async (trx) =>
      setReadCursor(trx, await as(trx, userId), {
        id: makeReadCursorId(userId, roomId, threadId),
        roomId,
        threadId,
        readSeq,
        receivedSeq: readSeq,
      }),
    )
  // Ali's unread shows on Priya's account switcher
  const leftUnread = new Set([
    `${mo}:${wholeSchool.id}`,
    `${priya}:${parents7b.id}`,
    `${mo}:${science7b.id}`,
    `${ali}:${science7b.id}`,
  ])
  for (const member of members) {
    if (!leftUnread.has(`${member.user_id}:${member.room_id}`)) {
      await read(member.user_id, member.room_id, member.last_seq)
    }
  }
  await read(mo, science7b.id, lastRead7b.seq)
  // Tara and Mo have read the thread on question 2, and Sam, who asked, has its replies unread
  for (const userId of [tara, mo]) await read(userId, science7b.id, lastReply.seq, question.id)

  // Mo's own settings and saves
  const moPreference = (roomId: string, changes: Parameters<typeof setRoomPreference>[2]['changes']) =>
    run(async (trx) =>
      setRoomPreference(trx, await as(trx, mo), {
        id: makeKeyedId('room_preference', mo, roomId),
        roomId,
        changes,
        updatedAt: new Date(),
      }),
    )
  await moPreference(science7b.id, { pinned: true })
  await moPreference(football.id, { mutedUntil: new Date(Date.now() + 8 * HOUR_MS), markedUnread: true })
  await moPreference(trip8.id, { hidden: true })
  await run(async (trx) =>
    setUserPreference(trx, await as(trx, mo), {
      id: makeKeyedId('user_preference', mo),
      changes: {
        quickReactions: ['👍', '❤️', '😂', '🎉', '🙏', '👀'],
        quietHoursStart: '21:00',
        quietHoursEnd: '07:00',
        chipLabelIds: [clubsLabel.id],
      },
      updatedAt: new Date(),
    }),
  )
  const save = (messageId: string, remindAt: Date | null, completedAt: Date | null = null) =>
    run(async (trx) =>
      saveMessage(trx, await as(trx, mo), {
        id: makeKeyedId('saved_message', mo, messageId),
        messageId,
        remindAt,
        completedAt,
        savedAt: new Date(),
      }),
    )
  await save(mention.id, new Date(Date.now() - HOUR_MS))
  await save(pollMessage.id, new Date(Date.now() + DAY_MS))
  await save(rules.id, new Date(Date.now() - DAY_MS), new Date())
  await save(training.id, null)
  await save(question.id, null)
  await run(async (trx) =>
    hidePerson(trx, await as(trx, mo), { id: makeKeyedId('hidden_person', mo, gina), hiddenUserId: gina }),
  )
  // A write the backend refused, as the app's settings list them
  await db
    .insertInto('sync.write_rejection')
    .values({
      user_id: mo,
      client_id: 'e2e-seed',
      table_name: 'message',
      row_id: crypto.randomUUID(),
      operation: 'PUT',
      reason_code: 'forbidden',
      reason: 'Only admins post in this room.',
      content: JSON.stringify({ room_id: parents7b.id, content: 'Can I post here?' }),
    })
    .execute()

  // Someone suspended, and an invite waiting for an address with no account yet
  await run(async (trx) =>
    setMemberSuspended(trx, await as(trx, olivia), { organisationId: organisation.id, userId: sid, suspended: true }),
  )
  await run(async (trx) =>
    inviteMember(trx, await as(trx, adam), {
      workspaceId: north.id,
      email: 'invited@jalwa.test',
      role: WorkspaceRole.member,
      roomIds: [football.id],
    }),
  )
}

export default seedE2eData
