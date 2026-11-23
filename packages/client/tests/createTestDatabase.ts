// The package runs on phones and in browsers, so only its tests see Node's types
/// <reference types="node" />

import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import { type Compilable, DummyDriver, Kysely, SqliteAdapter, SqliteIntrospector, SqliteQueryCompiler } from 'kysely'

import schema, { type Database } from '../src/schema.ts'

/**
 * A SQLite database with a table for each in the client schema, standing in for PowerSync's views, which queries read
 * the same way. Queries are built with Kysely and run here, as PowerSync's Kysely driver runs them on a device.
 */
const createTestDatabase = () => {
  const sqlite = new DatabaseSync(':memory:')
  for (const table of schema.tables) {
    const columns = table.columns.map((column) => `${column.name} ${column.type}`)
    sqlite.exec(`CREATE TABLE ${table.name} (id TEXT PRIMARY KEY, ${columns.join(', ')})`)
  }

  const db = new Kysely<Database>({
    dialect: {
      createAdapter: () => new SqliteAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (kysely) => new SqliteIntrospector(kysely),
      createQueryCompiler: () => new SqliteQueryCompiler(),
    },
  })

  const insert = <Table extends keyof Database>(table: Table, row: Partial<Database[Table]>) => {
    const id = row.id ?? crypto.randomUUID()
    const values = { ...row, id }
    const names = Object.keys(values)
    sqlite
      .prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...(Object.values(values) as SQLInputValue[]))
    return id
  }

  const all = <Row>(query: Compilable<Row>) => {
    const { sql, parameters } = query.compile()
    return sqlite.prepare(sql).all(...(parameters as SQLInputValue[])) as Row[]
  }

  return { db, insert, all }
}

export default createTestDatabase
