import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

export type LocalTransaction = {
  id: number
  entries: CrudEntry[]
}

/**
 * Splits a batch into its local transactions, in the order the device made them. PowerSync gives every write in a
 * local transaction the same tx_id. A write without one stands alone, under the negative of its op_id so it cannot
 * clash with a real transaction.
 */
const groupTransactions = (entries: readonly CrudEntry[]): LocalTransaction[] => {
  const transactions: LocalTransaction[] = []

  for (const entry of entries) {
    const id = entry.tx_id ?? -entry.op_id
    const last = transactions.at(-1)
    if (last?.id === id) last.entries.push(entry)
    else transactions.push({ id, entries: [entry] })
  }

  return transactions
}

export default groupTransactions
