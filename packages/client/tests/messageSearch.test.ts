import { AttachmentKind } from '@jalwa/shared/messages'
import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import {
  ftsQueryOf,
  MATCH_END,
  MATCH_START,
  messageSearchRebuildOf,
  messageSearchSetupOf,
  selectMessageSearch,
} from '../src/messageSearch.ts'
import createTestDatabase from './createTestDatabase.ts'

const WORKSPACE = 'north'
// The test database keeps each table's rows in store_<table>, a column each, where PowerSync keeps JSON
const STORE = {
  table: 'store_message',
  valueOf: (row: string, column: string) => (row === 'store_message' ? column : `${row}.${column}`),
}

const setUp = async () => {
  const database = createTestDatabase()
  const { db, insert } = database
  insert('user_room', { room_id: 'science', workspace_id: WORKSPACE, name: '7B Science', label_ids: '["year7"]' })
  insert('user_room', { room_id: 'football', workspace_id: WORKSPACE, name: 'Football club', label_ids: '[]' })
  insert('user_room', { room_id: 'south', workspace_id: 'south', name: 'South staff', label_ids: '[]' })
  // One before the index, which the set-up fills it with
  insert('message', {
    id: 'early',
    room_id: 'science',
    author_user_id: 'tara',
    content: 'Volcano diagrams are due',
    created_at: '2026-11-20T09:00:00.000Z',
  })
  for (const statement of messageSearchSetupOf(STORE)) await sql.raw(statement).execute(db)
  return database
}

const search = async (db: Awaited<ReturnType<typeof setUp>>['db'], text: string, filters = {}) =>
  (await selectMessageSearch({ workspaceId: WORKSPACE, query: ftsQueryOf(text), ...filters }, STORE.table).execute(db))
    .rows

describe('ftsQueryOf', () => {
  it('should make each word a prefix phrase, every one needed, and drop what would break the query', () => {
    expect(ftsQueryOf(' hand  in vol ')).toBe('"hand"* "in"* "vol"*')
    expect(ftsQueryOf('"quotes" and* ^caret')).toBe('"quotes"* "and"* "caret"*')
    expect(ftsQueryOf('   ')).toBe('')
  })
})

describe('selectMessageSearch', () => {
  it('should find messages by words and their starts, as written, edited and deleted, the newest first', async () => {
    const { db, insert } = await setUp()
    insert('message', {
      id: 'later',
      room_id: 'football',
      author_user_id: 'mo',
      content: 'Bring a volcano costume',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('message', {
      id: 'other',
      room_id: 'south',
      author_user_id: 'mo',
      content: 'Volcano in the south',
      created_at: '2026-11-22T09:00:00.000Z',
    })

    expect((await search(db, 'volc')).map((row) => row.id)).toEqual(['later', 'early'])
    expect((await search(db, 'volcano due')).map((row) => row.id)).toEqual(['early'])
    expect((await search(db, 'volcano'))[1]?.snippet).toBe(`${MATCH_START}Volcano${MATCH_END} diagrams are due`)

    await db.updateTable('message').set({ content: 'Football boots' }).where('id', '=', 'later').execute()
    expect((await search(db, 'volcano')).map((row) => row.id)).toEqual(['early'])
    expect((await search(db, 'boots')).map((row) => row.id)).toEqual(['later'])

    await db.updateTable('message').set({ deleted_at: '2026-11-23T09:00:00.000Z' }).where('id', '=', 'early').execute()
    expect(await search(db, 'volcano')).toEqual([])
    await db.deleteFrom('message').where('id', '=', 'later').execute()
    expect(await search(db, 'boots')).toEqual([])
  })

  it('should narrow to a room, a person, a kind of file and a room label', async () => {
    const { db, insert } = await setUp()
    const photo = insert('message', {
      room_id: 'football',
      author_user_id: 'mo',
      content: 'Volcano photo',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('attachment', { message_id: photo, kind: AttachmentKind.image })

    const ids = async (filters: object) => (await search(db, 'volcano', filters)).map((row) => row.id)
    expect(await ids({ roomId: 'science' })).toEqual(['early'])
    expect(await ids({ authorUserId: 'mo' })).toEqual([photo])
    expect(await ids({ kind: AttachmentKind.image })).toEqual([photo])
    expect(await ids({ roomLabelId: 'year7' })).toEqual(['early'])
  })

  it('should give the messages a filter finds with no words, such as everything one person sent', async () => {
    const { db, insert } = await setUp()
    insert('message', {
      id: 'mine',
      room_id: 'football',
      author_user_id: 'mo',
      content: 'Kick-off at 4',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    expect((await search(db, '', { authorUserId: 'mo' })).map(({ id, snippet }) => ({ id, snippet }))).toEqual([
      { id: 'mine', snippet: 'Kick-off at 4' },
    ])
  })

  it('should find a message once, with its new words, after a sync replaces its row', async () => {
    const { db } = await setUp()
    // PowerSync's sync writes a changed row as REPLACE INTO, which fires no delete trigger for the old one
    await sql`REPLACE INTO store_message (id, room_id, author_user_id, content, created_at)
      VALUES ('early', 'science', 'tara', 'Lava diagrams are due', '2026-11-20T09:00:00.000Z')`.execute(db)

    expect(await search(db, 'volcano')).toEqual([])
    expect((await search(db, 'lava')).map((row) => row.id)).toEqual(['early'])
  })

  it('should leave mentions out of what words find', async () => {
    const { db, insert } = await setUp()
    insert('message', {
      id: 'mention',
      room_id: 'science',
      author_user_id: 'tara',
      content: 'Thanks <@ab12cd34-0000-4000-8000-000000000000> and <@all>',
      created_at: '2026-11-21T09:00:00.000Z',
    })

    expect(await search(db, 'ab')).toEqual([])
    expect(await search(db, 'all')).toEqual([])
    expect((await search(db, 'than')).map((row) => row.id)).toEqual(['mention'])
  })

  it('should find a tag only where it is a tag, while its word finds both', async () => {
    const { db, insert } = await setUp()
    insert('message', {
      id: 'tagged',
      room_id: 'science',
      author_user_id: 'tara',
      content: 'Good pictures #Volcano',
      created_at: '2026-11-21T09:00:00.000Z',
    })

    expect((await search(db, '#volcano')).map((row) => row.id)).toEqual(['tagged'])
    expect((await search(db, '#volc pictures')).map((row) => row.id)).toEqual(['tagged'])
    expect((await search(db, 'volcano')).map((row) => row.id)).toEqual(['tagged', 'early'])
  })

  it('should leave out what hidden people wrote', async () => {
    const { db, insert } = await setUp()
    insert('hidden_person', { hidden_user_id: 'tara' })
    expect(await search(db, 'volcano')).toEqual([])
  })

  it('should put the index right after it drifts', async () => {
    const { db } = await setUp()
    await sql`DELETE FROM message_search`.execute(db)
    expect(await search(db, 'volcano')).toEqual([])
    for (const statement of messageSearchRebuildOf(STORE)) await sql.raw(statement).execute(db)
    expect((await search(db, 'volcano')).map((row) => row.id)).toEqual(['early'])
  })
})
