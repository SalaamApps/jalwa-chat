import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { UploadBatch } from '@jalwa/shared/uploads/UploadBatch'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { sql, type Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import AppError from '../errors/AppError.ts'
import AppNewerThanServerError from '../errors/AppNewerThanServerError.ts'
import FileNotUploadedError from '../errors/FileNotUploadedError.ts'
import NotAllowedError from '../errors/NotAllowedError.ts'
import UnknownTableError from '../errors/UnknownTableError.ts'
import UpgradeRequiredError from '../errors/UpgradeRequiredError.ts'
import type { FileStorage } from '../infra/storage/FileStorage.ts'
import { UPLOAD_ENTRIES_PER_USER, UPLOAD_PARK_AFTER_FAILURES, UPLOAD_PARK_AFTER_MS } from '../limits.ts'
import loadActor from '../permissions/loadActor.ts'
import consumeRateLimit from '../rateLimits/consumeRateLimit.ts'
import groupTransactions, { type LocalTransaction } from './groupTransactions.ts'
import TABLE_HANDLERS from './handlers/tableHandlers.ts'
import isConnectionError from './isConnectionError.ts'
import translateEntries from './translations/translateEntries.ts'

const ERROR_MAX_LENGTH = 2000

// Named failures that clear up by themselves, so the write is tried again rather than rejected, and never parked. A
// file still missing an hour after its upload URL was asked for fails with FileNeverUploadedError, which is rejected.
const RETRYABLE_ERRORS = [FileNotUploadedError]

type UploadBatchOptions = {
  db: Kysely<Database>
  storage: FileStorage
  actor: Actor
  minimumSchemaVersion: number
}

export type UploadResult = {
  applied: number
  rejected: number
  parked: number
}

const recordRejections = async (
  db: Kysely<Database>,
  {
    actor,
    clientId,
    transaction,
    reasonCode,
    reason,
  }: { actor: Actor; clientId: string; transaction: LocalTransaction; reasonCode: string; reason: string },
) => {
  await db
    .insertInto('sync.write_rejection')
    .values(
      transaction.entries.map((entry) => ({
        user_id: actor.userId,
        client_id: clientId,
        transaction_id: transaction.id,
        table_name: entry.type,
        row_id: entry.id,
        operation: entry.op,
        reason_code: reasonCode,
        reason,
        content: entry.data ? JSON.stringify(entry.data) : null,
      })),
    )
    .onConflict((conflict) =>
      conflict.columns(['user_id', 'client_id', 'transaction_id', 'table_name', 'row_id', 'operation']).doNothing(),
    )
    .execute()
}

// Counts an unexpected failure and says whether the transaction has now failed often enough, for long enough, to park
const countFailure = async (
  db: Kysely<Database>,
  { actor, clientId, transactionId, error }: { actor: Actor; clientId: string; transactionId: number; error: unknown },
): Promise<boolean> => {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, ERROR_MAX_LENGTH)
  const now = new Date()

  const failure = await db
    .insertInto('app.upload_failure')
    .values({
      client_id: clientId,
      transaction_id: transactionId,
      user_id: actor.userId,
      attempts: 1,
      first_failed_at: now,
      last_failed_at: now,
      last_error: message,
    })
    .onConflict((conflict) =>
      conflict.columns(['user_id', 'client_id', 'transaction_id']).doUpdateSet({
        attempts: sql`app.upload_failure.attempts + 1`,
        last_failed_at: now,
        last_error: message,
      }),
    )
    .returning(['attempts', 'first_failed_at'])
    .executeTakeFirstOrThrow()

  return (
    failure.attempts >= UPLOAD_PARK_AFTER_FAILURES &&
    now.getTime() - failure.first_failed_at.getTime() >= UPLOAD_PARK_AFTER_MS
  )
}

// Forgets a transaction's failures once it is done with. Its own try, so a failure here cannot undo the outcome.
const clearFailures = async (
  db: Kysely<Database>,
  { actor, clientId, transactionId }: { actor: Actor; clientId: string; transactionId: number },
) => {
  try {
    await db
      .deleteFrom('app.upload_failure')
      .where('user_id', '=', actor.userId)
      .where('client_id', '=', clientId)
      .where('transaction_id', '=', transactionId)
      .execute()
  } catch (error) {
    console.error('[UPLOAD] Could not clear upload failures', { clientId, transactionId }, error)
  }
}

/**
 * Applies a batch of a device's local writes. Each local transaction is one backend transaction, in the batch's order.
 *
 * - A transaction that breaks a rule rolls back alone and is answered with success, recorded as a rejected write for
 *   each of its writes, with what the device sent. The device's queue never wedges, and the rest carries on.
 * - An unexpected failure fails the whole request after earlier transactions committed. The device sends the batch
 *   again, and replays of what committed change nothing.
 * - A transaction that fails unexpectedly five times over at least ten minutes is parked as a rejected write saying
 *   it could not be sent, so one bug cannot stop a device receiving messages. A failure to reach the database or
 *   storage is not counted.
 */
const uploadBatch = async (
  { db, storage, actor, minimumSchemaVersion }: UploadBatchOptions,
  batch: UploadBatch,
): Promise<UploadResult> => {
  if (batch.schema_version < minimumSchemaVersion) throw new UpgradeRequiredError()
  if (batch.schema_version > CURRENT_UPLOAD_SCHEMA_VERSION) throw new AppNewerThanServerError()
  await consumeRateLimit(db, `upload:user:${actor.userId}`, UPLOAD_ENTRIES_PER_USER, Math.max(1, batch.crud.length))

  const entries = translateEntries(batch.crud, batch.schema_version)
  const result: UploadResult = { applied: 0, rejected: 0, parked: 0 }
  const transactions = groupTransactions(entries)
  // Read once, so a transaction that never failed before costs no delete when it is done with
  const failedBefore = await db
    .selectFrom('app.upload_failure')
    .select('transaction_id')
    .where('user_id', '=', actor.userId)
    .where('client_id', '=', batch.client_id)
    .execute()
  const failedTransactionIds = new Set(failedBefore.map((failure) => failure.transaction_id))

  for (const [index, transaction] of transactions.entries()) {
    const failureKey = { actor, clientId: batch.client_id, transactionId: transaction.id }

    try {
      await db.transaction().execute(async (trx) => {
        // Read again for each transaction, so a write that changes the person's own access, such as an admin's first
        // post in a room, counts for the writes after it
        const currentActor = await loadActor(trx, actor.userId)
        for (const entry of transaction.entries) {
          const handler = TABLE_HANDLERS.get(entry.type)
          if (!handler) throw new UnknownTableError()

          const run = { PUT: handler.put, PATCH: handler.patch, DELETE: handler.delete }[entry.op]
          if (!run) throw new NotAllowedError()

          await run({ trx, actor: currentActor, storage, transactionEntries: transaction.entries }, entry)
        }
      })
    } catch (error) {
      const retryable = RETRYABLE_ERRORS.some((ErrorClass) => error instanceof ErrorClass)
      if (retryable || isConnectionError(error)) {
        // The device sends the batch again, so the writes not done this time are not counted twice
        const notDone = transactions.slice(index).reduce((sum, rest) => sum + rest.entries.length, 0)
        await consumeRateLimit(db, `upload:user:${actor.userId}`, UPLOAD_ENTRIES_PER_USER, -notDone).catch(
          () => undefined,
        )
        throw error
      }

      if (error instanceof AppError) {
        await recordRejections(db, {
          actor,
          clientId: batch.client_id,
          transaction,
          reasonCode: error.code,
          reason: error.message,
        })
        if (failedTransactionIds.has(transaction.id)) await clearFailures(db, failureKey)
        result.rejected += 1
        continue
      }

      const shouldPark = await countFailure(db, { ...failureKey, error })
      if (!shouldPark) throw error

      console.error(
        '[UPLOAD] Parked a local transaction that kept failing',
        { clientId: batch.client_id, transactionId: transaction.id },
        error,
      )
      await recordRejections(db, {
        actor,
        clientId: batch.client_id,
        transaction,
        reasonCode: 'could_not_send',
        reason: "Couldn't send. Copy what you wrote and try again later.",
      })
      await clearFailures(db, failureKey)
      result.parked += 1
      continue
    }

    if (failedTransactionIds.has(transaction.id)) await clearFailures(db, failureKey)
    result.applied += 1
  }

  return result
}

export default uploadBatch
