type Preference = { marked_unread: number | null; unread_from_seq: number | null }

/**
 * Where a room's "New messages" line goes as it opens: how far the person had read, or just before the message they
 * marked unread, if that is earlier.
 */
const readSeqAtOpenOf = (readSeq: number, preference: Preference | null): number => {
  const unreadFromSeq = preference?.marked_unread ? preference.unread_from_seq : null
  return unreadFromSeq ? Math.min(readSeq, unreadFromSeq - 1) : readSeq
}

export default readSeqAtOpenOf
