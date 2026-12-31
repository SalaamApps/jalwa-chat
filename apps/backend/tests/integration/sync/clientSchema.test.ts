import { readFile } from 'node:fs/promises'

import schema from '@jalwa/client/schema'
import { BOOLEAN_COLUMNS, JSON_COLUMNS } from '@jalwa/client/toUploadData'
import * as tableSchemas from '@jalwa/shared/uploads/tableSchemas'
import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import TABLE_HANDLERS from '../../../src/sync/handlers/tableHandlers.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const SYNC_CONFIG_PATH = new URL('../../../../../powersync/sync-config.yaml', import.meta.url)

type SyncConfig = { streams: Record<string, { query?: string; queries?: string[] }> }

// What each table's uploads may carry, by the table a device writes
const UPLOAD_SCHEMAS: Record<string, { shape: Record<string, unknown> }[]> = {
  message: [tableSchemas.MessagePutSchema, tableSchemas.MessagePatchSchema],
  attachment: [tableSchemas.AttachmentPutSchema],
  message_reaction: [tableSchemas.MessageReactionPutSchema],
  poll: [tableSchemas.PollPutSchema, tableSchemas.PollPatchSchema],
  poll_vote: [tableSchemas.PollVotePutSchema],
  calendar_event: [tableSchemas.CalendarEventPutSchema, tableSchemas.CalendarEventPatchSchema],
  message_pin: [tableSchemas.MessagePinPutSchema],
  message_acknowledgement: [tableSchemas.MessageAcknowledgementPutSchema],
  message_forward: [tableSchemas.MessageForwardPutSchema],
  todo: [tableSchemas.TodoPutSchema, tableSchemas.TodoPatchSchema],
  todo_response: [tableSchemas.TodoResponsePutSchema],
  todo_review: [tableSchemas.TodoReviewPutSchema],
  read_cursor: [tableSchemas.ReadCursorPutSchema],
  room_preference: [tableSchemas.RoomPreferencePutSchema],
  user_preference: [tableSchemas.UserPreferencePutSchema],
  saved_message: [tableSchemas.SavedMessagePutSchema],
  scheduled_message: [tableSchemas.ScheduledMessagePutSchema, tableSchemas.ScheduledMessagePatchSchema],
  hidden_person: [tableSchemas.HiddenPersonPutSchema],
  // A device only deletes these
  write_rejection: [],
  unheard_voice_note: [],
}

// SQLite has no booleans or arrays, so a device holds booleans and whole numbers as integers and the rest as text
const INTEGER_TYPES = new Set(['boolean', 'smallint', 'integer', 'bigint'])

// The tables the streams send to devices: each data query selects every column of one table, or some columns of one
// into a device table of its own name, as `SELECT id, name FROM "sync"."table" AS device_table`
const readSentTables = async () => {
  const config = parse(await readFile(SYNC_CONFIG_PATH, 'utf8')) as SyncConfig
  const queries = Object.values(config.streams).flatMap(
    (stream) => stream.queries ?? (stream.query ? [stream.query] : []),
  )
  return queries.flatMap((query) => {
    const match = /^\s*SELECT\s+(?<selected>.+?)\s+FROM\s+"sync"\."(?<table>\w+)"(?:\s+AS\s+(?<as>\w+))?/is.exec(query)
    if (!match?.groups?.table) return []
    const { selected = '', table, as = table } = match.groups
    const columns = /^(?:\w+\.)?\*$/.test(selected.trim()) ? null : selected.split(',').map((column) => column.trim())
    return [{ table, as, columns }]
  })
}

const readColumns = async () =>
  (
    await sql<{ table_name: string; column_name: string; data_type: string }>`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'sync' AND column_name != 'id'
    `.execute(testDatabase.db)
  ).rows

describe('the client schema', () => {
  it('should declare every column of every table the streams send, with its SQLite type, and nothing else', async () => {
    const [sentTables, columns] = await Promise.all([readSentTables(), readColumns()])
    const sent = [
      ...new Set(
        sentTables.flatMap(({ table, as, columns: selected }) =>
          columns
            .filter((row) => row.table_name === table && (!selected || selected.includes(row.column_name)))
            .map((row) => `${as}.${row.column_name} ${INTEGER_TYPES.has(row.data_type) ? 'INTEGER' : 'TEXT'}`),
        ),
      ),
    ].toSorted()
    // Local-only columns, which the device writes and the backend never sends
    const localOnly = new Set(['message.edit_base_at'])
    const declared = schema.tables
      // Local-only tables, such as drafts, stay on the device and are never sent
      .filter((table) => !table.localOnly)
      .flatMap((table) => table.columns.map((column) => `${table.name}.${column.name} ${column.type}`))
      .filter((name) => !localOnly.has(name.split(' ')[0] ?? ''))
      .toSorted()

    expect(declared).toEqual(sent)
  })

  it('should turn back every boolean and array a device uploads, which SQLite holds as integers and text', async () => {
    expect(Object.keys(UPLOAD_SCHEMAS).toSorted()).toEqual([...TABLE_HANDLERS.keys()].toSorted())
    const types = new Map((await readColumns()).map((row) => [`${row.table_name}.${row.column_name}`, row.data_type]))
    const needed = Object.entries(UPLOAD_SCHEMAS).flatMap(([table, schemas]) =>
      [...new Set(schemas.flatMap((uploadSchema) => Object.keys(uploadSchema.shape)))].flatMap((column) => {
        // Fields the backend reads that are not columns of their own
        if (column === 'edit_base_at') return []
        const type = types.get(`${table}.${column}`)
        if (type === undefined) throw new Error(`${table}.${column} is uploaded but is not a column`)
        if (type === 'boolean') return [`${table}.${column} boolean`]
        if (type === 'json' || type === 'jsonb' || type === 'ARRAY') return [`${table}.${column} json`]
        return []
      }),
    )
    const converted = [
      ...Object.entries(BOOLEAN_COLUMNS).flatMap(([table, columns]) =>
        columns.map((column) => `${table}.${column} boolean`),
      ),
      ...Object.entries(JSON_COLUMNS).flatMap(([table, columns]) => columns.map((column) => `${table}.${column} json`)),
    ]

    expect(converted.toSorted()).toEqual(needed.toSorted())
  })
})
