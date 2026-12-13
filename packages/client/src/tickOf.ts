// A clock while on its way, one tick once the server has it, two once read, two in colour once everyone has
export type Tick = 'pending' | 'sent' | 'seen' | 'read'

type Receipt = { user_id: string; read_seq: number | null }

/**
 * How far everyone else in the room has read, lowest first, for tickOf. Work it out once for the room, not once per
 * message, as a big room has a receipt for each of thousands of members.
 */
export const readSeqsOf = (receipts: Receipt[], userId: string): number[] =>
  // map makes a new array, so sorting it in place leaves the receipts alone
  receipts
    .filter((receipt) => receipt.user_id !== userId)
    .map((receipt) => receipt.read_seq ?? 0)
    .sort((a, b) => a - b)

// How many of the read positions, lowest first, are at seq or past it, by halving the list
const countAtOrPast = (readSeqs: number[], seq: number) => {
  let low = 0
  let high = readSeqs.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((readSeqs[middle] ?? 0) < seq) low = middle + 1
    else high = middle
  }
  return readSeqs.length - low
}

/**
 * The ticks on the person's own message: a clock while it is on its way, one tick once the server has it, two once
 * someone has read it, and two in colour once everyone else in the room has. readSeqs comes from readSeqsOf.
 */
const tickOf = (seq: number | null, readSeqs: number[]): Tick => {
  if (seq === null) return 'pending'
  const readers = countAtOrPast(readSeqs, seq)
  if (readers === 0) return 'sent'
  return readers === readSeqs.length ? 'read' : 'seen'
}

export default tickOf
