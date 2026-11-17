import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import TRANSLATIONS from './translations.ts'

type TranslateEntriesOptions = {
  toVersion?: number
  translations?: ReadonlyMap<number, (entry: CrudEntry) => CrudEntry>
}

// Brings every entry from the app's schema version to the current one, one version at a time
const translateEntries = (
  entries: readonly CrudEntry[],
  fromVersion: number,
  { toVersion = CURRENT_UPLOAD_SCHEMA_VERSION, translations = TRANSLATIONS }: TranslateEntriesOptions = {},
): CrudEntry[] => {
  let translated = [...entries]

  for (let version = fromVersion; version < toVersion; version++) {
    const translate = translations.get(version)
    if (translate) translated = translated.map(translate)
  }

  return translated
}

export default translateEntries
