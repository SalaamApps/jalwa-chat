// The package runs on phones and in browsers, so only its tests see Node's types
/// <reference types="node" />

import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import { type Compilable, Kysely, SqliteDialect } from 'kysely'

import schema, { type Database } from '../src/schema.ts'

/**
 * A SQLite database with a table for each in the client schema, standing in for PowerSync's views, which queries read
 * and writes change the same way. Kysely runs on it as PowerSync's Kysely driver runs on a device.
 */
const createTestDatabase = () => {
  const sqlite = new DatabaseSync(':memory:')
  for (const table of schema.tables) {
    const columns = table.columns.map((column) => `${column.name} ${column.type}`)
    sqlite.exec(`CREATE TABLE ${table.name} (id TEXT PRIMARY KEY, ${columns.join(', ')})`)
  }

  // Node's SQLite in the shape Kysely's SQLite dialect expects, which is better-sqlite3's
  const db = new Kysely<Database>({
    dialect: new SqliteDialect({
      database: {
        close: () => {
          sqlite.close()
        },
        prepare: (sql) => {
          const statement = sqlite.prepare(sql)
          return {
            reader: statement.columns().length > 0,
            all: (parameters) => statement.all(...(parameters as SQLInputValue[])),
            run: (parameters) => statement.run(...(parameters as SQLInputValue[])),
            iterate: (parameters) => statement.iterate(...(parameters as SQLInputValue[])),
          }
        },
      },
    }),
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
