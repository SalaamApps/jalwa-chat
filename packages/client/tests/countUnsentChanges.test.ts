/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite'

import { describe, expect, it } from 'vitest'

import countUnsentChanges from '../src/countUnsentChanges.ts'

// PowerSync's queue table, with a row per local write as PowerSync stores it
const queueOf = (...tables: string[]) => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, tx_id INTEGER, data TEXT)')
  for (const table of tables) {
    sqlite
      .prepare('INSERT INTO ps_crud (tx_id, data) VALUES (1, ?)')
      .run(JSON.stringify({ op: 'PATCH', type: table, id: 'a', data: {} }))
  }
  return { get: (query: string) => Promise.resolve(sqlite.prepare(query).get() as never) }
}

describe('countUnsentChanges', () => {
  it('should count the person’s own changes', async () => {
    expect(await countUnsentChanges(queueOf('message', 'reaction'))).toBe(2)
  })

  it('should not count read and received positions, which the app sends by itself', async () => {
    expect(await countUnsentChanges(queueOf('read_cursor', 'read_cursor'))).toBe(0)
    expect(await countUnsentChanges(queueOf('read_cursor', 'message'))).toBe(1)
  })
})
