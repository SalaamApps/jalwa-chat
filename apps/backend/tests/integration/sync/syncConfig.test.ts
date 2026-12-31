import { readFile } from 'node:fs/promises'

import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const SYNC_CONFIG_PATH = new URL('../../../../../powersync/sync-config.yaml', import.meta.url)

type Stream = { query?: string; queries?: string[]; with?: Record<string, string> }
type SyncConfig = { with?: Record<string, string>; streams: Record<string, Stream> }

type ParsedQuery = { stream: string; table: string; columns: string[] }

const SQL_WORDS = new Set(['and', 'or', 'in', 'is', 'not', 'null', 'true', 'false'])

const readFilterWords = (filter: string, cteNames: readonly string[]) =>
  (
    filter
      .replace(/'[^']*'/g, '')
      .replace(/\b(auth|subscription|connection)\.\w+\([^)]*\)/g, '')
      .match(/\b[a-z_][a-z0-9_.]*\b/gi) ?? []
  ).filter((word) => !SQL_WORDS.has(word.toLowerCase()) && !cteNames.includes(word))

// Stands in for a subquery in the query around it, so its words are not read as columns there
const SUBQUERY = 'subquery'

// Takes out each `(SELECT ...)`, so it is read as a query of its own
const takeSubqueries = (text: string) => {
  const subqueries: string[] = []
  let outer = ''
  let index = 0
  while (index < text.length) {
    const start = text.slice(index).search(/\(\s*SELECT\b/i)
    if (start === -1) break

    outer += text.slice(index, index + start)
    let depth = 0
    let end = index + start
    for (; end < text.length; end++) {
      if (text[end] === '(') depth++
      if (text[end] === ')') depth--
      if (depth === 0) break
    }
    subqueries.push(text.slice(index + start + 1, end))
    outer += SUBQUERY
    index = end + 1
  }

  return { outer: outer + text.slice(index), subqueries }
}

/**
 * Reads a query of the forms the config uses, giving the columns it names in each table:
 *
 * - SELECT <* or columns> FROM "sync"."table" [AS device_table] WHERE <filter>
 * - SELECT a.* FROM "sync"."a" a, "sync"."b" b WHERE a.x = b.x AND ..., where every column is named with its table
 * - either, with `IN (SELECT ...)` subqueries of the first form in its filter
 */
const parseQuery = (text: string, { stream, cteNames }: { stream: string; cteNames: string[] }): ParsedQuery[] => {
  const { outer, subqueries } = takeSubqueries(text)
  const subqueryColumns = subqueries.flatMap((subquery) => parseQuery(subquery, { stream, cteNames }))
  const match = /^SELECT\s+(?<selected>.+?)\s+FROM\s+(?<from>.+?)(?:\s+WHERE\s+(?<filter>.+))?$/is.exec(
    outer.trim().replace(/\s+/g, ' '),
  )
  if (!match?.groups) throw new Error(`Cannot read the query in ${stream}: ${text}`)

  const { selected = '', from = '', filter = '' } = match.groups
  const tables = from.split(',').map((part) => {
    const table = /^\s*"(?<schema>\w+)"\."(?<name>\w+)"(?:\s+(?:AS\s+)?(?<alias>\w+))?\s*$/i.exec(part)?.groups
    if (!table?.name) throw new Error(`Cannot read the tables in ${stream}: ${from}`)
    if (table.schema !== 'sync') {
      throw new Error(`${stream} reads ${table.schema}.${table.name}, outside the sync schema`)
    }
    return { name: table.name, alias: table.alias ?? table.name }
  })

  const words = readFilterWords(filter, [...cteNames, SUBQUERY])
  const [onlyTable] = tables
  if (tables.length === 1 && onlyTable) {
    const selectedColumns = selected === '*' ? [] : selected.split(',').map((column) => column.trim())
    return [{ stream, table: onlyTable.name, columns: [...selectedColumns, ...words] }, ...subqueryColumns]
  }

  // In a join, every column is named with its table's alias
  const joined = tables.map((table) => ({
    stream,
    table: table.name,
    columns: words.flatMap((word) => {
      const [alias, column] = word.split('.')
      return alias === table.alias && column ? [column] : []
    }),
  }))
  return [...joined, ...subqueryColumns]
}

const readSyncConfigQueries = async (): Promise<ParsedQuery[]> => {
  const config = parse(await readFile(SYNC_CONFIG_PATH, 'utf8')) as SyncConfig
  const globalCtes = config.with ?? {}

  return Object.entries(config.streams).flatMap(([stream, definition]) => {
    const ctes = { ...globalCtes, ...definition.with }
    const cteNames = Object.keys(ctes)
    const queries = definition.queries ?? (definition.query ? [definition.query] : [])

    return [...Object.values(ctes), ...queries].flatMap((text) => parseQuery(text, { stream, cteNames }))
  })
}

const readSyncColumns = async () => {
  const { rows } = await sql<{ table_name: string; column_name: string }>`
    select table_name, column_name from information_schema.columns where table_schema = 'sync'
  `.execute(testDatabase.db)

  const columnsByTable = new Map<string, Set<string>>()
  for (const row of rows) {
    const columns = columnsByTable.get(row.table_name) ?? new Set()
    columns.add(row.column_name)
    columnsByTable.set(row.table_name, columns)
  }
  return columnsByTable
}

describe('the PowerSync sync config', () => {
  it('should name only tables and columns that exist in the sync schema', async () => {
    const [queries, columnsByTable] = await Promise.all([readSyncConfigQueries(), readSyncColumns()])

    const missing = queries.flatMap(({ stream, table, columns }) => {
      const tableColumns = columnsByTable.get(table)
      if (!tableColumns) return [`${stream}: sync.${table}`]
      return columns.filter((column) => !tableColumns.has(column)).map((column) => `${stream}: sync.${table}.${column}`)
    })

    expect(queries.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })

  it('should read every table in the sync schema, to send it or to look up who gets what', async () => {
    const [queries, columnsByTable] = await Promise.all([readSyncConfigQueries(), readSyncColumns()])
    const readTables = new Set(queries.map((query) => query.table))

    expect([...columnsByTable.keys()].filter((table) => !readTables.has(table))).toEqual([])
  })

  it('should give every synced table the id column PowerSync keys rows by', async () => {
    const columnsByTable = await readSyncColumns()

    expect([...columnsByTable].filter(([, columns]) => !columns.has('id')).map(([table]) => table)).toEqual([])
  })
})
