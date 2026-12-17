type Person = { user_id: string; has_signed_in: number | null }
type Receipt = { user_id: string; read_seq: number | null; received_seq: number | null }

type ReadListOf<P extends Person> = {
  // Everyone in the room but the message's author
  others: P[]
  receipts: Receipt[]
  // The message's; null while it is still on its way
  seq: number | null
  // For an @important message, who has acknowledged it; null for any other
  acknowledgedUserIds: string[] | null
}

/**
 * Message info's sections: who acknowledged an @important message, who read it, who has it on their device but hasn't
 * read it, who doesn't have it yet, and who has never signed in, so can't have. Someone who acknowledged it has read
 * it, whatever their cursor says while it syncs, and someone who read it has it.
 */
const readListOf = <P extends Person>({ others, receipts, seq, acknowledgedUserIds }: ReadListOf<P>) => {
  const acknowledgedIds = new Set(acknowledgedUserIds)
  const receiptOf = new Map(receipts.map((receipt) => [receipt.user_id, receipt]))
  const hasRead = (person: P) => seq !== null && (receiptOf.get(person.user_id)?.read_seq ?? 0) >= seq
  const hasReceived = (person: P) => seq !== null && (receiptOf.get(person.user_id)?.received_seq ?? 0) >= seq

  const acknowledged = others.filter((person) => acknowledgedIds.has(person.user_id))
  const rest = others.filter((person) => !acknowledgedIds.has(person.user_id))
  const unread = rest.filter((person) => !hasRead(person))
  return {
    acknowledged,
    readers: rest.filter(hasRead),
    delivered: unread.filter(hasReceived),
    waiting: unread.filter((person) => person.has_signed_in && !hasReceived(person)),
    neverSignedIn: unread.filter((person) => !person.has_signed_in && !hasReceived(person)),
  }
}

export default readListOf
