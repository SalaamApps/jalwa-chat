type Person = { user_id: string; has_signed_in: number | null }
type Receipt = { user_id: string; read_seq: number | null }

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
 * Message info's sections: who acknowledged an @important message, who read it, who hasn't yet, and who has never
 * signed in, so can't have. Someone who acknowledged it has read it, whatever their cursor says while it syncs.
 */
const readListOf = <P extends Person>({ others, receipts, seq, acknowledgedUserIds }: ReadListOf<P>) => {
  const acknowledgedIds = new Set(acknowledgedUserIds)
  const readSeqOf = new Map(receipts.map((receipt) => [receipt.user_id, receipt.read_seq ?? 0]))
  const hasRead = (person: P) => seq !== null && (readSeqOf.get(person.user_id) ?? 0) >= seq

  const acknowledged = others.filter((person) => acknowledgedIds.has(person.user_id))
  const rest = others.filter((person) => !acknowledgedIds.has(person.user_id))
  const unread = rest.filter((person) => !hasRead(person))
  return {
    acknowledged,
    readers: rest.filter(hasRead),
    waiting: unread.filter((person) => person.has_signed_in),
    neverSignedIn: unread.filter((person) => !person.has_signed_in),
  }
}

export default readListOf
