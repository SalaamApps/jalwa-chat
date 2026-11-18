type Source = { from_period_id: string | null }

/**
 * The period a person reads a room from, given their sources in it, or null when they read it in full. Sources combine
 * generously: any source in full gives the room in full, and otherwise the earliest period any source gives wins.
 */
const getFirstPeriodId = (
  sources: readonly Source[],
  startSeqByPeriodId: ReadonlyMap<string, number>,
): string | null => {
  let firstPeriodId: string | null = null

  for (const source of sources) {
    if (source.from_period_id === null) return null

    const startSeq = startSeqByPeriodId.get(source.from_period_id) ?? 0
    const firstStartSeq = firstPeriodId === null ? Infinity : (startSeqByPeriodId.get(firstPeriodId) ?? 0)
    if (startSeq < firstStartSeq) firstPeriodId = source.from_period_id
  }

  return firstPeriodId
}

export default getFirstPeriodId
