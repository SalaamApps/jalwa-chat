import { z } from 'zod'

export enum UploadOperation {
  put = 'PUT',
  patch = 'PATCH',
  delete = 'DELETE',
}

/**
 * One local write, as PowerSync's CrudEntry.toJSON() gives it. `type` is the table, `data` holds the columns written
 * (all of them for PUT, the changed ones for PATCH, none for DELETE), and `tx_id` is the local transaction.
 */
export const CrudEntrySchema = z.object({
  op_id: z.number().int(),
  op: z.enum(UploadOperation),
  type: z.string().min(1).max(64),
  id: z.string().min(1).max(64),
  tx_id: z.number().int().nullable().optional(),
  data: z.record(z.string(), z.unknown()).nullable().optional(),
})

export type CrudEntry = z.infer<typeof CrudEntrySchema>

export const UPLOAD_BATCH_MAX_ENTRIES = 1000
// The backend refuses a larger request. The app splits its queue into batches under this size, and one entry is far
// smaller, so every write fits in some batch.
export const UPLOAD_BATCH_MAX_BYTES = 8 * 1024 * 1024 // 8 MB

export const UploadBatchSchema = z.object({
  schema_version: z.number().int().positive(),
  client_id: z.string().min(1).max(100),
  crud: z.array(CrudEntrySchema).max(UPLOAD_BATCH_MAX_ENTRIES),
})

export type UploadBatch = z.infer<typeof UploadBatchSchema>
