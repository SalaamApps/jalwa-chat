import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { afterEach, describe, expect, it, vi } from 'vitest'

import AppNewerThanServerError from '../../../src/errors/AppNewerThanServerError.ts'
import FileNotUploadedError from '../../../src/errors/FileNotUploadedError.ts'
import TooManyRequestsError from '../../../src/errors/TooManyRequestsError.ts'
import UpgradeRequiredError from '../../../src/errors/UpgradeRequiredError.ts'
import TABLE_HANDLERS from '../../../src/sync/handlers/tableHandlers.ts'
import createTestDevice, { put, remove } from '../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const message = (roomId: string, content = 'Hello', id: string = crypto.randomUUID()) =>
  put('message', id, { room_id: roomId, content, client_created_at: new Date().toISOString() })

const readMessages = (roomId: string) =>
  testDatabase.db
    .selectFrom('sync.message')
    .select(['id', 'content', 'seq'])
    .where('room_id', '=', roomId)
    .orderBy('seq')
    .execute()

// Tables whose writes fail the way a bug would, for testing what happens to writes that keep failing
const FAILING_TABLE = 'test_failing_table'
let failWith: () => Error = () => new Error('a bug')
TABLE_HANDLERS.set(FAILING_TABLE, { put: () => Promise.reject(failWith()) })

let flakyFailuresLeft = 0
TABLE_HANDLERS.set('test_flaky_table', {
  put: async (context, entry) => {
    if (flakyFailuresLeft > 0) {
      flakyFailuresLeft -= 1
      throw new Error('flaky')
    }
    await TABLE_HANDLERS.get('message')?.put?.(context, { ...entry, type: 'message' })
  },
})

afterEach(() => {
  vi.useRealTimers()
  failWith = () => new Error('a bug')
})

describe('uploadBatch', () => {
  it('should apply each local transaction in the order the device made them', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)

    const result = await device.send(
      [message(room.id, 'First')],
      [message(room.id, 'Second')],
      [message(room.id, 'Third')],
    )

    expect(result).toEqual({ applied: 3, rejected: 0, parked: 0 })
    expect((await readMessages(room.id)).map((row) => row.content)).toEqual(['First', 'Second', 'Third'])
  })

  it('should apply a whole batch sent twice once, so a retry after a lost response changes nothing', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const crud = device.build([message(room.id, 'Once')], [message(room.id, 'Twice?')])

    await device.sendEntries(crud)
    const second = await device.sendEntries(crud)

    expect(second).toEqual({ applied: 2, rejected: 0, parked: 0 })
    expect(await readMessages(room.id)).toHaveLength(2)
  })

  it('should roll back a refused transaction alone, record its writes as rejected with their content, and carry on', async () => {
    const { room, olly } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, olly)
    const refusedId = crypto.randomUUID()

    const result = await device.send([message(room.id, 'Not my room', refusedId)])

    expect(result).toEqual({ applied: 0, rejected: 1, parked: 0 })
    const [rejection] = await device.readRejections()
    expect(rejection).toMatchObject({
      user_id: olly.userId,
      table_name: 'message',
      row_id: refusedId,
      operation: 'PUT',
      reason_code: 'forbidden',
      reason: 'You are not allowed to do that.',
      content: expect.objectContaining({ content: 'Not my room' }) as unknown,
    })
  })

  it('should record a refused write once when the batch is sent again after a lost response', async () => {
    const { room, olly } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, olly)
    const crud = device.build([message(room.id, 'Not my room')])

    await device.sendEntries(crud)
    const second = await device.sendEntries(crud)

    expect(second).toEqual({ applied: 0, rejected: 1, parked: 0 })
    expect(await device.readRejections()).toHaveLength(1)
  })

  it('should keep the writes of a refused transaction together: none of them applies', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const messageId = crypto.randomUUID()

    const result = await device.send(
      [
        message(room.id, 'With a broken poll', messageId),
        put('poll', crypto.randomUUID(), {
          message_id: messageId,
          question: 'Q?',
          options: [{ id: 'a', text: 'Only one' }],
        }),
      ],
      [message(room.id, 'The next one')],
    )

    expect(result).toEqual({ applied: 1, rejected: 1, parked: 0 })
    expect((await readMessages(room.id)).map((row) => row.content)).toEqual(['The next one'])
    const rejections = await device.readRejections()
    expect(rejections.map((rejection) => [rejection.table_name, rejection.reason_code])).toEqual([
      ['message', 'invalid_poll'],
      ['poll', 'invalid_poll'],
    ])
  })

  it('should reject a write to a table devices may not write', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)

    await device.send(
      [put('room', crypto.randomUUID(), { name: 'Sneaky' })],
      [put('room_member', crypto.randomUUID(), {})],
    )

    expect((await device.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'unknown_table',
      'unknown_table',
    ])
  })

  it('should reject an operation a table does not take', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)

    await device.send([remove('attachment', crypto.randomUUID())], [put('write_rejection', crypto.randomUUID(), {})])

    expect((await device.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'not_allowed',
      'not_allowed',
    ])
  })

  it('should reject a write whose columns fail the table schema', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const now = new Date().toISOString()

    await device.send(
      [put('message', crypto.randomUUID(), { room_id: 'not-a-uuid', content: 'x', client_created_at: now })],
      [put('message', crypto.randomUUID(), { room_id: room.id, client_created_at: now })],
      [put('message', crypto.randomUUID(), { room_id: room.id, content: 'x'.repeat(10_001), client_created_at: now })],
      [put('message', crypto.randomUUID(), { room_id: room.id, content: 'x', client_created_at: 'yesterday' })],
    )

    expect((await device.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'validation_failed',
      'validation_failed',
      'validation_failed',
      'validation_failed',
    ])
  })

  it('should reject a write whose parent was rejected in an earlier transaction', async () => {
    const { room, olly } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, olly)
    const messageId = crypto.randomUUID()

    await device.send(
      [message(room.id, 'Not my room', messageId)],
      [
        put('message_reaction', makeKeyedId('message_reaction', messageId, olly.userId), {
          message_id: messageId,
          emoji: '👍',
          reacted_at: new Date().toISOString(),
        }),
      ],
    )

    expect((await device.readRejections()).map((rejection) => [rejection.table_name, rejection.reason_code])).toEqual([
      ['message', 'forbidden'],
      ['message_reaction', 'parent_missing'],
    ])
  })

  it('should fail the request on an unexpected error, after committing the transactions before it', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)

    await expect(
      device.send(
        [message(room.id, 'Before the bug')],
        [put(FAILING_TABLE, crypto.randomUUID(), {})],
        [message(room.id, 'After the bug')],
      ),
    ).rejects.toThrow('a bug')

    expect((await readMessages(room.id)).map((row) => row.content)).toEqual(['Before the bug'])
  })

  it('should park a transaction that failed five times over ten minutes, and let the rest through', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const crud = device.build(
      [put(FAILING_TABLE, crypto.randomUUID(), { content: 'Lost words' })],
      [message(room.id, 'Waiting behind it')],
    )
    const start = Date.now()

    for (let attempt = 0; attempt < 4; attempt++) {
      vi.setSystemTime(start + attempt * 3 * 60 * 1000)
      await expect(device.sendEntries(crud)).rejects.toThrow('a bug')
    }

    vi.setSystemTime(start + 12 * 60 * 1000)
    const result = await device.sendEntries(crud)

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 1 })
    const [rejection] = await device.readRejections()
    expect(rejection).toMatchObject({ reason_code: 'could_not_send', content: { content: 'Lost words' } })
    expect((await readMessages(room.id)).map((row) => row.content)).toEqual(['Waiting behind it'])
  })

  it('should not park a transaction that failed five times within ten minutes', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const crud = device.build([put(FAILING_TABLE, crypto.randomUUID(), {})])

    for (let attempt = 0; attempt < 6; attempt++) {
      await expect(device.sendEntries(crud)).rejects.toThrow('a bug')
    }

    expect(await device.readRejections()).toEqual([])
  })

  it('should not count a failure to reach the database or storage towards parking', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    failWith = () => Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' })
    const crud = device.build([put(FAILING_TABLE, crypto.randomUUID(), {})])
    const start = Date.now()

    for (let attempt = 0; attempt < 6; attempt++) {
      vi.setSystemTime(start + attempt * 5 * 60 * 1000)
      await expect(device.sendEntries(crud)).rejects.toThrow('connection refused')
    }

    expect(await device.readRejections()).toEqual([])
    const failures = await testDatabase.db
      .selectFrom('app.upload_failure')
      .selectAll()
      .where('client_id', '=', device.clientId)
      .execute()
    expect(failures).toEqual([])
  })

  it('should never park a write whose file is still uploading, however long it takes', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    failWith = () => new FileNotUploadedError()
    const crud = device.build([put(FAILING_TABLE, crypto.randomUUID(), {})])
    const start = Date.now()

    for (let attempt = 0; attempt < 8; attempt++) {
      vi.setSystemTime(start + attempt * 5 * 60 * 1000)
      await expect(device.sendEntries(crud)).rejects.toThrow(FileNotUploadedError)
    }

    expect(await device.readRejections()).toEqual([])
  })

  it('should count failures per person, so a device id someone else uses cannot park their writes', async () => {
    const { jane, olly } = await setUpRoomWithMembers(testDatabase.db)
    const sharedClientId = crypto.randomUUID()
    const janeDevice = createTestDevice(testDatabase, jane, { clientId: sharedClientId })
    const ollyDevice = createTestDevice(testDatabase, olly, { clientId: sharedClientId })
    const janeCrud = janeDevice.build([put(FAILING_TABLE, crypto.randomUUID(), { content: 'Jane' })])
    const ollyCrud = ollyDevice.build([put(FAILING_TABLE, crypto.randomUUID(), { content: 'Olly' })])
    const start = Date.now()

    for (let attempt = 0; attempt < 4; attempt++) {
      vi.setSystemTime(start + attempt * 3 * 60 * 1000)
      await expect(ollyDevice.sendEntries(ollyCrud)).rejects.toThrow('a bug')
    }
    vi.setSystemTime(start + 12 * 60 * 1000)

    // Olly's four failures would make this Jane's fifth, ten minutes after the first
    await expect(janeDevice.sendEntries(janeCrud)).rejects.toThrow('a bug')
    expect(await janeDevice.readRejections()).toEqual([])
  })

  it('should forget earlier failures once the transaction goes through', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    flakyFailuresLeft = 2
    const crud = device.build([
      put('test_flaky_table', crypto.randomUUID(), {
        room_id: room.id,
        content: 'Eventually',
        client_created_at: new Date().toISOString(),
      }),
    ])

    await expect(device.sendEntries(crud)).rejects.toThrow('flaky')
    await expect(device.sendEntries(crud)).rejects.toThrow('flaky')
    await device.sendEntries(crud)

    expect((await readMessages(room.id)).map((row) => row.content)).toEqual(['Eventually'])
    const failures = await testDatabase.db
      .selectFrom('app.upload_failure')
      .selectAll()
      .where('client_id', '=', device.clientId)
      .execute()
    expect(failures).toEqual([])
  })

  it('should refuse an app below the minimum schema version, leaving its writes queued', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const crud = device.build([message(room.id)])

    await expect(device.sendEntries(crud, { schemaVersion: 1, minimumSchemaVersion: 2 })).rejects.toThrow(
      UpgradeRequiredError,
    )

    expect(await readMessages(room.id)).toEqual([])
    expect(await device.readRejections()).toEqual([])
  })

  it('should hold the writes of an app newer than the backend until the backend is updated', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const crud = device.build([message(room.id)])

    await expect(device.sendEntries(crud, { schemaVersion: CURRENT_UPLOAD_SCHEMA_VERSION + 1 })).rejects.toThrow(
      AppNewerThanServerError,
    )

    expect(await readMessages(room.id)).toEqual([])
    expect(await device.readRejections()).toEqual([])
  })

  it('should limit how many writes one person uploads a minute, counting every write in a batch', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    const windowMs = 60 * 1000
    const now = Date.now()
    await testDatabase.db
      .insertInto('app.rate_limit')
      .values({ key: `upload:user:${jane.userId}`, window_started_at: new Date(now - (now % windowMs)), count: 4999 })
      .execute()

    await expect(device.send([message(room.id)], [message(room.id)])).rejects.toThrow(TooManyRequestsError)
    expect(await readMessages(room.id)).toEqual([])
  })

  it('should not count again the writes a stuck batch did not reach, when it is sent again', async () => {
    const { room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    failWith = () => new FileNotUploadedError()
    const stuck = [put(FAILING_TABLE, crypto.randomUUID(), {})]
    const waiting = Array.from({ length: 999 }, () => [message(room.id)])
    const crud = device.build(stuck, ...waiting)

    for (let attempt = 0; attempt < 6; attempt++) {
      await expect(device.sendEntries(crud)).rejects.toThrow(FileNotUploadedError)
    }

    expect(await readMessages(room.id)).toEqual([])
  })

  it('should accept writes queued offline in a read-only organisation within the grace, and reject them after', async () => {
    const { organisation, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const device = createTestDevice(testDatabase, jane)
    await testDatabase.db
      .updateTable('app.organisation')
      .set({ read_only_at: new Date(Date.now() - 24 * 60 * 60 * 1000) })
      .where('id', '=', organisation.id)
      .execute()
    const { default: loadActor } = await import('../../../src/permissions/loadActor.ts')
    const readOnlyDevice = createTestDevice(testDatabase, await loadActor(testDatabase.db, jane.userId))

    expect(await readOnlyDevice.send([message(room.id, 'Written offline')])).toMatchObject({ applied: 1 })

    await testDatabase.db
      .updateTable('app.organisation')
      .set({ read_only_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
      .where('id', '=', organisation.id)
      .execute()
    const lateDevice = createTestDevice(testDatabase, await loadActor(testDatabase.db, jane.userId))

    expect(await lateDevice.send([message(room.id, 'Too late')])).toMatchObject({ rejected: 1 })
    expect(device).toBeDefined()
  })
})
