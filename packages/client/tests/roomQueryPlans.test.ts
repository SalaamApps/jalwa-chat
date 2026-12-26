// The package runs on phones and in browsers, so only its tests see Node's types
/// <reference types="node" />

import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import type { Compilable } from 'kysely'
import { describe, expect, it } from 'vitest'

import selectRoomList from '../src/queries/selectRoomList.ts'
import selectRoomMessages from '../src/queries/selectRoomMessages.ts'
import selectUnreceivedRooms from '../src/queries/selectUnreceivedRooms.ts'
import schema from '../src/schema.ts'
import createTestDatabase from './createTestDatabase.ts'

const sqlTypeOf = (type: string) => (type === 'INTEGER' || type === 'REAL' ? type : 'TEXT')

/**
 * Laid out as PowerSync lays out a device's database: each table's rows as JSON behind a view, and the schema's
 * indexes on the values taken out of it. Empty, as SQLite on a phone plans without statistics.
 */
const createPowerSyncLayout = () => {
  const sqlite = new DatabaseSync(':memory:')
  for (const table of schema.tables) {
    const store = `ps_data__${table.name}`
    const valueOf = (name: string) => {
      const type = table.columns.find((column) => column.name === name)?.type ?? 'TEXT'
      return `CAST(json_extract(data, '$.${name}') AS ${sqlTypeOf(type)})`
    }
    sqlite.exec(`CREATE TABLE ${store} (id TEXT PRIMARY KEY, data TEXT)`)
    const columns = table.columns.map((column) => `${valueOf(column.name)} AS ${column.name}`)
    sqlite.exec(`CREATE VIEW ${table.name} AS SELECT id, ${columns.join(', ')} FROM ${store}`)
    for (const index of table.indexes) {
      const values = index.columns.map((column) => valueOf(column.name))
      sqlite.exec(`CREATE INDEX ${store}__${index.name} ON ${store}(${values.join(', ')})`)
    }
  }
  return sqlite
}

// Only compiles the queries, as the plans are read from the layout above
const { db } = createTestDatabase()

// How the query reads messages, one line for each time it does
const messageReadsOf = (query: Compilable) => {
  const { sql, parameters } = query.compile()
  const plan = createPowerSyncLayout()
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...(parameters as SQLInputValue[]))
  return plan.map((row) => String(row.detail)).filter((detail) => detail.includes('ps_data__message '))
}

// What made the room list take seconds: reading every message outside a thread, of every room, for each room
const readsEveryMessage = (read: string) => read.startsWith('SCAN') || read.endsWith('__thread (<expr>=?)')

describe('room query plans', () => {
  it.each([
    ['the room list', selectRoomList(db, { userId: 'me', workspaceId: 'north' })],
    ['a room’s messages', selectRoomMessages(db, { roomId: 'science', limit: 50 })],
    ['the rooms not yet received', selectUnreceivedRooms(db)],
  ])('should find %s by the room index, not by reading every message', (_, query) => {
    const reads = messageReadsOf(query)

    expect(reads.length).toBeGreaterThan(0)
    expect(reads.filter(readsEveryMessage)).toEqual([])
  })
})
