type Period = {
  id: string
  start_seq: number
  started_at: Date
}

/**
 * The history period a message lands in: the one current when it was written, by the device's time capped at when
 * the backend received it. Never earlier than the author's own first period, so an author who reads from when they
 * joined always sees what they wrote. Null when it was written before the room's first period.
 *
 * `periods` is in order of start.
 */
const getMessagePeriodId = (
  periods: readonly Period[],
  writtenAt: Date,
  authorFirstPeriodId: string | null,
): string | null => {
  const written = periods.findLast((period) => period.started_at.getTime() <= writtenAt.getTime()) ?? null
  if (!authorFirstPeriodId) return written?.id ?? null

  const authorFirst = periods.find((period) => period.id === authorFirstPeriodId)
  if (!authorFirst) return written?.id ?? null
  if (!written || written.start_seq < authorFirst.start_seq) return authorFirst.id
  return written.id
}

export default getMessagePeriodId
