import { readFile } from 'node:fs/promises'

import schema from '@jalwa/client/schema'
import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const SYNC_CONFIG_PATH = new URL('../../../../../powersync/sync-config.yaml', import.meta.url)

type SyncConfig = { streams: Record<string, { query?: string; queries?: string[] }> }

// The tables the streams send to devices, as each data query selects every column of one table
const readSentTables = async () => {
  const config = parse(await readFile(SYNC_CONFIG_PATH, 'utf8')) as SyncConfig
  const queries = Object.values(config.streams).flatMap(
    (stream) => stream.queries ?? (stream.query ? [stream.query] : []),
  )
  return new Set(queries.map((query) => /^\s*SELECT\s+(?:\w+\.)?\*\s+FROM\s+"sync"\."(\w+)"/i.exec(query)?.[1]))
}

describe('the client schema', () => {
  it('should declare every column of every table the streams send, and nothing else', async () => {
    const sentTables = await readSentTables()
    const { rows } = await sql<{ table_name: string; column_name: string }>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'sync' AND column_name != 'id'
    `.execute(testDatabase.db)
    const sent = rows
      .filter((row) => sentTables.has(row.table_name))
      .map((row) => `${row.table_name}.${row.column_name}`)
      .toSorted()
    // Local-only columns, which the device writes and the backend never sends
    const localOnly = new Set(['message.edit_base_at'])
    const declared = schema.tables
      .flatMap((table) => table.columns.map((column) => `${table.name}.${column.name}`))
      .filter((name) => !localOnly.has(name))
      .toSorted()

    expect(declared).toEqual(sent)
  })
})
