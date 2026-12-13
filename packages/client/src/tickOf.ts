// A clock while on its way, one tick once the server has it, two once read, two in colour once everyone has
export type Tick = 'pending' | 'sent' | 'seen' | 'read'

type Receipt = { user_id: string; read_seq: number | null }

/**
 * The ticks on the person's own message: a clock while it is on its way, one tick once the server has it, two once
 * someone has read it, and two in colour once everyone else in the room has.
 */
const tickOf = (seq: number | null, { userId, receipts }: { userId: string; receipts: Receipt[] }): Tick => {
  if (seq === null) return 'pending'
  const others = receipts.filter((receipt) => receipt.user_id !== userId)
  const readers = others.filter((receipt) => (receipt.read_seq ?? 0) >= seq).length
  if (readers === 0) return 'sent'
  return readers === others.length ? 'read' : 'seen'
}

export default tickOf
