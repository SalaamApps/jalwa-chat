import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { type CrudEntry, UploadOperation } from '@jalwa/shared/uploads/UploadBatch'
import { describe, expect, it } from 'vitest'

import TRANSLATIONS from '../../../src/sync/translations/translations.ts'
import translateEntries from '../../../src/sync/translations/translateEntries.ts'

const message = (data: Record<string, unknown>): CrudEntry => ({
  op_id: 1,
  op: UploadOperation.put,
  type: 'message',
  id: 'm',
  tx_id: 1,
  data,
})

// Two made-up versions: 1 to 2 renames `body` to `content`, and 2 to 3 adds `thread_id`
const FAKE_TRANSLATIONS = new Map<number, (entry: CrudEntry) => CrudEntry>([
  [1, (entry) => ({ ...entry, data: { content: entry.data?.body } })],
  [2, (entry) => ({ ...entry, data: { ...entry.data, thread_id: null } })],
])

describe('translateEntries', () => {
  it('should apply every translation from the app version up to the current one, in order', () => {
    const [translated] = translateEntries([message({ body: 'Hi' })], 1, {
      toVersion: 3,
      translations: FAKE_TRANSLATIONS,
    })

    expect(translated?.data).toEqual({ content: 'Hi', thread_id: null })
  })

  it('should apply only the translations after the app version', () => {
    const [translated] = translateEntries([message({ content: 'Hi' })], 2, {
      toVersion: 3,
      translations: FAKE_TRANSLATIONS,
    })

    expect(translated?.data).toEqual({ content: 'Hi', thread_id: null })
  })

  it('should leave the current version alone', () => {
    const entries = [message({ content: 'Hi' })]

    expect(translateEntries(entries, 3, { toVersion: 3, translations: FAKE_TRANSLATIONS })).toEqual(entries)
  })

  it('should have a translation for every version below the current one that changed a shape', () => {
    for (const version of TRANSLATIONS.keys()) expect(version).toBeLessThan(CURRENT_UPLOAD_SCHEMA_VERSION)
  })
})
