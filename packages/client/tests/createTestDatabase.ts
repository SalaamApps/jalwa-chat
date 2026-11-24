// The package runs on phones and in browsers, so only its tests see Node's types
/// <reference types="node" />

import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

import { type Compilable, Kysely, SqliteDialect } from 'kysely'

import schema, { type Database } from '../src/schema.ts'

/**
 * A SQLite database with a view for each table in the client schema, standing in for PowerSync's, which queries read
 * and writes change the same way. Kysely runs on it as PowerSync's Kysely driver runs on a device.
 */
const createTestDatabase = () => {
  const sqlite = new DatabaseSync(':memory:')
  // Like PowerSync's, each table is a view over a table that holds its rows, written through INSTEAD OF triggers, so
  // a write a view refuses, such as ON CONFLICT, fails here as it would on a device
  for (const table of schema.tables) {
    const names = table.columns.map((column) => column.name)
    const store = `store_${table.name}`
    sqlite.exec(`
      CREATE TABLE ${store} (id TEXT PRIMARY KEY, ${table.columns.map((column) => `${column.name} ${column.type}`).join(', ')});
      CREATE VIEW ${table.name} AS SELECT id, ${names.join(', ')} FROM ${store};
      CREATE TRIGGER ${table.name}_insert INSTEAD OF INSERT ON ${table.name} BEGIN
        INSERT INTO ${store} (id, ${names.join(', ')}) VALUES (NEW.id, ${names.map((name) => `NEW.${name}`).join(', ')});
      END;
      CREATE TRIGGER ${table.name}_update INSTEAD OF UPDATE ON ${table.name} BEGIN
        UPDATE ${store} SET ${names.map((name) => `${name} = NEW.${name}`).join(', ')} WHERE id = OLD.id;
      END;
      CREATE TRIGGER ${table.name}_delete INSTEAD OF DELETE ON ${table.name} BEGIN
        DELETE FROM ${store} WHERE id = OLD.id;
      END;
    `)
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
