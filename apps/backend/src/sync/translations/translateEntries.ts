import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import TRANSLATIONS from './translations.ts'

// Brings every entry from the app's schema version to the current one, one version at a time
const translateEntries = (entries: readonly CrudEntry[], fromVersion: number): CrudEntry[] => {
  let translated = [...entries]

  for (let version = fromVersion; version < CURRENT_UPLOAD_SCHEMA_VERSION; version++) {
    const translate = TRANSLATIONS.get(version)
    if (translate) translated = translated.map(translate)
  }

  return translated
}

export default translateEntries
