import { AttachmentKind } from '@jalwa/shared/messages'
import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import selectFileSearch from '../src/fileSearch.ts'
import {
  ftsQueryOf,
  MATCH_END,
  MATCH_START,
  type MessageSearch,
  messageSearchRebuildOf,
  messageSearchSetupOf,
  selectMessageSearch,
} from '../src/messageSearch.ts'
import createTestDatabase from './createTestDatabase.ts'

const WORKSPACE = 'north'
const MO = 'ab12cd34-0000-4000-8000-000000000000'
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

type Filters = Partial<MessageSearch> & { areTasks?: boolean }

const searchOf = (text: string, filters: Partial<MessageSearch>): MessageSearch => ({
  workspaceId: WORKSPACE,
  userId: MO,
  query: ftsQueryOf(text),
  limit: 50,
  ...filters,
})

const search = async (
  db: Awaited<ReturnType<typeof setUp>>['db'],
  text: string,
  { areTasks = false, ...filters }: Filters = {},
) => (await selectMessageSearch(searchOf(text, filters), { areTasks, table: STORE.table }).execute(db)).rows

const searchFiles = async (
  db: Awaited<ReturnType<typeof setUp>>['db'],
  text: string,
  filters: Partial<MessageSearch> = {},
) => (await selectFileSearch(searchOf(text, filters), { table: STORE.table }).execute(db)).rows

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

  it('should narrow to a room, a person, what it has, its dates and a room label', async () => {
    const { db, insert } = await setUp()
    const photo = insert('message', {
      room_id: 'football',
      author_user_id: 'mo',
      content: 'Volcano photo',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('attachment', { message_id: photo, kind: AttachmentKind.image })

    const link = insert('message', {
      room_id: 'football',
      author_user_id: 'mo',
      content: 'Volcano pictures: https://example.com/volcanoes',
      created_at: '2026-11-22T09:00:00.000Z',
    })

    const ids = async (filters: Filters) => (await search(db, 'volcano', filters)).map((row) => row.id)
    expect(await ids({ roomId: 'science' })).toEqual(['early'])
    expect(await ids({ authorUserId: 'mo' })).toEqual([link, photo])
    expect(await ids({ has: 'photos' })).toEqual([photo])
    expect(await ids({ has: 'voice' })).toEqual([])
    expect(await ids({ has: 'links' })).toEqual([link])
    expect(await ids({ roomLabelId: 'year7' })).toEqual(['early'])
    expect(await ids({ since: '2026-11-21T09:00:00.000Z', until: '2026-11-22T09:00:00.000Z' })).toEqual([photo])
    expect(await ids({ limit: 1 })).toEqual([link])
  })

  it('should narrow to messages that mention the person, or that they saved without a reminder', async () => {
    const { db, insert } = await setUp()
    const post = (id: string, content: string, author = 'tara') =>
      insert('message', {
        id,
        room_id: 'science',
        author_user_id: author,
        content,
        created_at: '2026-11-21T09:00:00.000Z',
      })
    post('me', `Goggles please, <@${MO}>`)
    post('everyone', '<!all> goggles on Friday')
    post('important', '<!important> goggles are needed')
    post('mine', '<!all> I have spare goggles', MO)
    post('other', '<@ab12cd34-0000-4000-8000-000000000001> has goggles')
    insert('saved_message', { message_id: 'other' })
    insert('saved_message', { message_id: 'important', remind_at: '2026-11-22T09:00:00.000Z' })

    const ids = async (text: string, filters: Filters) => (await search(db, text, filters)).map((row) => row.id).sort()
    expect(await ids('goggles', { only: 'mentions' })).toEqual(['everyone', 'important', 'me'])
    expect(await ids('', { only: 'mentions' })).toEqual(['everyone', 'important', 'me'])
    expect(await ids('goggles', { only: 'saved' })).toEqual(['other'])
  })

  it('should find a poll by its question, and give what a message with no text holds', async () => {
    const { db, insert } = await setUp()
    const poll = insert('message', {
      room_id: 'science',
      author_user_id: 'tara',
      content: '',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('poll', { message_id: poll, question: 'Which day suits the Volcano visit?' })

    expect((await search(db, 'visit volc')).map((row) => [row.id, row.poll_question])).toEqual([
      [poll, 'Which day suits the Volcano visit?'],
    ])
    expect((await search(db, 'volcano', { has: 'polls' })).map((row) => row.id)).toEqual([poll])
    expect((await search(db, 'volcano trip', { has: 'polls' })).map((row) => row.id)).toEqual([])
  })

  it('should find an event by its title', async () => {
    const { db, insert } = await setUp()
    const event = insert('message', {
      room_id: 'science',
      author_user_id: 'tara',
      content: '',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('calendar_event', { message_id: event, title: 'Volcano museum visit' })

    expect((await search(db, 'museum')).map((row) => [row.id, row.event_title])).toEqual([
      [event, 'Volcano museum visit'],
    ])
  })

  it('should keep tasks apart from other messages', async () => {
    const { db, insert } = await setUp()
    insert('message', {
      id: 'homework',
      room_id: 'science',
      author_user_id: 'tara',
      content: 'Hand in your volcano diagram',
      created_at: '2026-11-21T09:00:00.000Z',
    })
    insert('todo', { message_id: 'homework' })

    expect((await search(db, 'volcano')).map((row) => row.id)).toEqual(['early'])
    expect((await search(db, 'volcano', { areTasks: true })).map((row) => row.id)).toEqual(['homework'])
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

describe('selectFileSearch', () => {
  it('should find files by their name, then by their message, and all of them with no words', async () => {
    const { db, insert } = await setUp()
    const post = (id: string, content: string, day: number) =>
      insert('message', {
        id,
        room_id: 'football',
        author_user_id: 'mo',
        content,
        created_at: `2026-11-${day}T09:00:00.000Z`,
      })
    post('named', 'The sheet', 20)
    post('about', 'My volcano', 21)
    post('spoken', '', 22)
    insert('attachment', { id: 'sheet', message_id: 'named', kind: AttachmentKind.file, name: 'Volcano-sheet.pdf' })
    insert('attachment', { id: 'photo', message_id: 'about', kind: AttachmentKind.image, name: 'IMG_1.jpg' })
    insert('attachment', { id: 'note', message_id: 'spoken', kind: AttachmentKind.audio, name: 'volcano-note.m4a' })

    const ids = async (text: string, filters: Partial<MessageSearch> = {}) =>
      (await searchFiles(db, text, filters)).map((row) => [row.id, row.is_name_match])
    expect(await ids('volcano')).toEqual([
      ['sheet', 1],
      ['photo', 0],
    ])
    expect(await ids('#volcano')).toEqual([])
    expect(await ids('volcano', { has: 'photos' })).toEqual([['photo', 0]])
    expect(await ids('', { authorUserId: 'mo' })).toEqual([
      ['note', 0],
      ['photo', 0],
      ['sheet', 0],
    ])
  })
})
