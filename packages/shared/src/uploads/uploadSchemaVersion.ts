/**
 * The shape of uploads this code writes and reads. Raise it when an upload's shape changes, and add a translation
 * from the old shape in apps/backend/src/sync/translations. The backend accepts every version an app released in the
 * last 12 months sends.
 */
export const CURRENT_UPLOAD_SCHEMA_VERSION = 1
