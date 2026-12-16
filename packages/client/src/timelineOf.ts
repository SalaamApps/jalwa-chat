type Message = {
  id: string
  seq: number | null
  author_user_id: string | null
  created_at: string | null
  client_created_at: string | null
}

type RoomEvent = { id: string; seq: number | null; created_at: string | null }

export type TimelineItem<M extends Message, E extends RoomEvent> =
  | { type: 'day'; key: string; label: string }
  | { type: 'unread'; key: 'unread' }
  | { type: 'event'; key: string; event: E }
  | { type: 'message'; key: string; message: M; isFirstInRun: boolean; isLastInRun: boolean }

// Messages from one person this close together share a run: one name at the top, one avatar at the bottom
const RUN_GAP_MS = 60 * 1000

// The backend's time, or the author's for a message still on its way
export const timeOf = (message: { created_at: string | null; client_created_at: string | null }) =>
  new Date(message.created_at ?? message.client_created_at ?? 0)

const dayKeyOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`

// Calendar days, not 24-hour steps, as a day around a clock change is 23 or 25 hours long
const dayLabelOf = (date: Date, now: Date) => {
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      (24 * 60 * 60 * 1000),
  )
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return date.toLocaleDateString('en-GB', { weekday: 'long' })
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

type Options = {
  userId: string
  // The person's read cursor when the room opened: a "New messages" line goes before the first message after it
  readSeq: number
  now: Date
}

/**
 * A room's messages and events as the list draws them, oldest first, in seq order: a line for each new day, a "New
 * messages" line at the person's read cursor, and each message marked as the first or last of its author's run.
 * Messages still on their way have no seq and come last.
 */
const timelineOf = <M extends Message, E extends RoomEvent>(
  messages: M[],
  events: E[],
  { userId, readSeq, now }: Options,
): TimelineItem<M, E>[] => {
  const entries = [
    ...messages.map((message) => ({ seq: message.seq ?? Number.MAX_SAFE_INTEGER, time: timeOf(message), message })),
    ...events.map((event) => ({
      seq: event.seq ?? Number.MAX_SAFE_INTEGER,
      time: new Date(event.created_at ?? 0),
      event,
    })),
  ].sort((first, second) => first.seq - second.seq)

  const items: TimelineItem<M, E>[] = []
  let lastDay = ''
  let hasUnreadLine = false
  let previous: { authorId: string | null; time: Date } | null = null

  for (const entry of entries) {
    const day = dayKeyOf(entry.time)
    if (day !== lastDay) {
      // Keyed by place, as a clock that was wrong can bring a day back further down
      items.push({ type: 'day', key: `day-${items.length}`, label: dayLabelOf(entry.time, now) })
      lastDay = day
      previous = null
    }

    if ('event' in entry) {
      items.push({ type: 'event', key: entry.event.id, event: entry.event })
      previous = null
      continue
    }

    const { message } = entry
    const isUnread = message.seq !== null && message.seq > readSeq && message.author_user_id !== userId
    if (isUnread && !hasUnreadLine && readSeq > 0) {
      items.push({ type: 'unread', key: 'unread' })
      hasUnreadLine = true
      previous = null
    }

    const isFirstInRun =
      previous === null ||
      previous.authorId !== message.author_user_id ||
      entry.time.getTime() - previous.time.getTime() > RUN_GAP_MS
    // Each message starts as the last of its run, until the next one joins the run
    const last = items.at(-1)
    items.push({ type: 'message', key: message.id, message, isFirstInRun, isLastInRun: true })
    if (!isFirstInRun && last?.type === 'message') last.isLastInRun = false
    previous = { authorId: message.author_user_id, time: entry.time }
  }

  return items
}

export default timelineOf
