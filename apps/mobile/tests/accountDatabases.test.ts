import { beforeEach, describe, expect, it, vi } from 'vitest'

// The native modules, faked: files in a set, the keychain in a map, and databases that note when they open and close
const fake = vi.hoisted(() => ({
  files: new Set<string>(),
  keychain: new Map<string, string>(),
  events: [] as string[],
  unreadable: new Set<string>(),
}))

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('@jalwa/client/schema', () => ({ default: {} }))
vi.mock('@op-engineering/op-sqlite', () => ({ IOS_LIBRARY_PATH: '/library', ANDROID_DATABASE_PATH: '/databases' }))

vi.mock('expo-secure-store', () => ({
  getItemAsync: (key: string) => Promise.resolve(fake.keychain.get(key) ?? null),
  setItemAsync: (key: string, value: string) => {
    fake.keychain.set(key, value)
    return Promise.resolve()
  },
  deleteItemAsync: (key: string) => {
    fake.keychain.delete(key)
    return Promise.resolve()
  },
}))

vi.mock('expo-file-system', () => {
  class Directory {
    constructor(readonly uri: string) {}
    get exists() {
      return true
    }
    list() {
      return [...fake.files].map((path) => new File(this, path.slice(path.lastIndexOf('/') + 1)))
    }
  }
  class File {
    readonly path: string
    readonly name: string
    constructor(directory: Directory, name: string) {
      this.path = `${directory.uri.replace('file://', '')}/${name}`
      this.name = name
    }
    get exists() {
      return fake.files.has(this.path)
    }
    delete() {
      fake.events.push(`delete ${this.name}`)
      fake.files.delete(this.path)
    }
  }
  return { Directory, File }
})

vi.mock('@jalwa/client/setupMessageSearch', () => ({ default: () => Promise.resolve() }))
vi.mock('../src/search/useRecentSearches.ts', () => ({ deleteRecentSearches: () => Promise.resolve() }))

vi.mock('../src/attachments/files.ts', () => ({
  deletePendingFiles: (userId: string) => fake.events.push(`delete pending files of ${userId}`),
  deletePendingFilesExcept: () => undefined,
}))

vi.mock('@powersync/react-native', () => ({
  PowerSyncDatabase: class {
    readonly name: string
    readonly key: string
    constructor({ database }: { database: { dbFilename: string; sqliteOptions: { encryptionKey: string } } }) {
      this.name = database.dbFilename
      this.key = database.sqliteOptions.encryptionKey
      fake.files.add(`/library/${this.name}`)
      fake.events.push(`open ${this.name}`)
    }
    waitForReady() {
      if (fake.unreadable.has(this.name)) {
        fake.unreadable.delete(this.name)
        return Promise.reject(new Error('file is not a database'))
      }
      return Promise.resolve()
    }
    async close() {
      await Promise.resolve()
      fake.events.push(`close ${this.name}`)
    }
  },
}))

const { closeAccountDatabase, deleteAccountDatabase, deleteAccountDatabasesExcept, openAccountDatabase } =
  await import('../src/sync/accountDatabases.ts')

type FakeDatabase = { name: string; key: string }

describe('accountDatabases', () => {
  beforeEach(() => {
    fake.files.clear()
    fake.keychain.clear()
    fake.events.length = 0
    fake.unreadable.clear()
  })

  it('should keep using the same key after the database is closed and opened again', async () => {
    const first = (await openAccountDatabase('ali')) as unknown as FakeDatabase
    await closeAccountDatabase('ali')
    const second = (await openAccountDatabase('ali')) as unknown as FakeDatabase

    expect(first.key).toMatch(/^[0-9a-f]{64}$/)
    expect(second.key).toBe(first.key)
    await closeAccountDatabase('ali')
  })

  it('should give each account its own file and key', async () => {
    const ali = (await openAccountDatabase('ali')) as unknown as FakeDatabase
    const maya = (await openAccountDatabase('maya')) as unknown as FakeDatabase

    expect(ali.name).not.toBe(maya.name)
    expect(ali.key).not.toBe(maya.key)
    await closeAccountDatabase('ali')
    await closeAccountDatabase('maya')
  })

  it('should delete the file, the files beside it, the files waiting to upload and the key, after closing', async () => {
    await openAccountDatabase('mo')
    fake.files.add('/library/jalwa-mo.db-wal')

    await deleteAccountDatabase('mo')

    expect(fake.files.size).toBe(0)
    expect(fake.keychain.size).toBe(0)
    expect(fake.events.indexOf('close jalwa-mo.db')).toBeLessThan(fake.events.indexOf('delete jalwa-mo.db'))
    expect(fake.events).toContain('delete pending files of mo')
  })

  it('should delete the file even when its key is already gone', async () => {
    fake.files.add('/library/jalwa-mo.db')

    await deleteAccountDatabase('mo')

    expect(fake.files.size).toBe(0)
  })

  it('should wait for an open still under way before deleting, so nothing is left behind', async () => {
    const opening = openAccountDatabase('mo')
    // The provider closes as the session ends, and sign-out deletes at the same time
    const closing = closeAccountDatabase('mo')
    await deleteAccountDatabase('mo')
    await Promise.all([opening, closing])

    expect(fake.files.size).toBe(0)
    expect(fake.keychain.size).toBe(0)
    expect(fake.events.filter((event) => event === 'close jalwa-mo.db')).toHaveLength(1)
    expect(fake.events.indexOf('close jalwa-mo.db')).toBeLessThan(fake.events.indexOf('delete jalwa-mo.db'))
  })

  it('should wait for a close still under way before opening again, as when a push’s sync ends as the app opens', async () => {
    await openAccountDatabase('mo')

    const closing = closeAccountDatabase('mo')
    const reopening = openAccountDatabase('mo')
    await Promise.all([closing, reopening])

    expect(fake.events).toEqual(['open jalwa-mo.db', 'close jalwa-mo.db', 'open jalwa-mo.db'])
  })

  it('should start a database again when its key is missing, as after restoring a backup', async () => {
    fake.files.add('/library/jalwa-sam.db')

    await openAccountDatabase('sam')

    expect(fake.events.slice(0, 2)).toEqual(['delete jalwa-sam.db', 'open jalwa-sam.db'])
    await closeAccountDatabase('sam')
  })

  it('should replace a database it cannot read', async () => {
    fake.unreadable.add('jalwa-sam.db')

    const db = (await openAccountDatabase('sam')) as unknown as FakeDatabase

    expect(fake.events).toEqual(['open jalwa-sam.db', 'close jalwa-sam.db', 'delete jalwa-sam.db', 'open jalwa-sam.db'])
    expect(db.name).toBe('jalwa-sam.db')
    await closeAccountDatabase('sam')
  })

  it('should delete files left by accounts no longer signed in, and keep the rest', () => {
    fake.files.add('/library/jalwa-mo.db')
    fake.files.add('/library/jalwa-mo.db-wal')
    fake.files.add('/library/jalwa-ali.db')
    fake.files.add('/library/something-else.db')

    deleteAccountDatabasesExcept(['ali'])

    expect([...fake.files].sort()).toEqual(['/library/jalwa-ali.db', '/library/something-else.db'])
  })
})
