/**
 * A clock while on its way, one tick once the server has it, two faint ones once it is on everyone else's device, two
 * once someone has read it, and two in colour once everyone has
 */
export type Tick = 'pending' | 'sent' | 'delivered' | 'seen' | 'read'

type Receipt = { user_id: string; read_seq: number | null; received_seq: number | null }

// How far everyone else in the room has read and received it, each lowest first
export type ReceiptSeqs = { readSeqs: number[]; receivedSeqs: number[] }

// A thread's messages have no receipts, so they stay at one tick
export const NO_RECEIPTS: ReceiptSeqs = { readSeqs: [], receivedSeqs: [] }

/**
 * How far everyone else in the room has read and received it, lowest first, for tickOf. Work it out once for the
 * room, not once per message, as a big room has a receipt for each of thousands of members. Reading a message means
 * it was received, whatever the received position says.
 */
export const receiptSeqsOf = (receipts: Receipt[], userId: string): ReceiptSeqs => {
  const others = receipts.filter((receipt) => receipt.user_id !== userId)
  // map makes new arrays, so sorting them in place leaves the receipts alone
  return {
    readSeqs: others.map((receipt) => receipt.read_seq ?? 0).sort((a, b) => a - b),
    receivedSeqs: others
      .map((receipt) => Math.max(receipt.received_seq ?? 0, receipt.read_seq ?? 0))
      .sort((a, b) => a - b),
  }
}

// How many of the positions, lowest first, are at seq or past it, by halving the list
const countAtOrPast = (seqs: number[], seq: number) => {
  let low = 0
  let high = seqs.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((seqs[middle] ?? 0) < seq) low = middle + 1
    else high = middle
  }
  return seqs.length - low
}

/**
 * The ticks on the person's own message: a clock while it is on its way, one tick once the server has it, two faint
 * ones once it has reached everyone else's device, two once someone has read it, and two in colour once everyone
 * has. The seqs come from receiptSeqsOf.
 */
const tickOf = (seq: number | null, { readSeqs, receivedSeqs }: ReceiptSeqs): Tick => {
  if (seq === null) return 'pending'
  const readers = countAtOrPast(readSeqs, seq)
  if (readers > 0) return readers === readSeqs.length ? 'read' : 'seen'
  const receivers = countAtOrPast(receivedSeqs, seq)
  return receivers > 0 && receivers === receivedSeqs.length ? 'delivered' : 'sent'
}

export default tickOf
