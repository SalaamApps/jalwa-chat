import parseJsonColumn from './parseJsonColumn.ts'

// Names past this many are counted, so a task for half the room stays one line
const NAMES_SHOWN_MAX = 3

/**
 * Who a task names, for its card: "for you, Sam Patel and 2 others", or null for a task that asks everyone in the
 * room. So a task made from someone's message shows openly who it was set for.
 */
const taskAudienceOf = (
  chosenUserIds: string | null,
  { userId, nameOf }: { userId: string; nameOf: (userId: string) => string },
): string | null => {
  const chosen = parseJsonColumn<string[]>(chosenUserIds, [])
  if (chosen.length === 0) return null

  const names = chosen.slice(0, NAMES_SHOWN_MAX).map((chosenId) => (chosenId === userId ? 'you' : nameOf(chosenId)))
  const others = chosen.length - names.length
  if (others > 0) return `for ${names.join(', ')} and ${others === 1 ? '1 other' : `${String(others)} others`}`
  if (names.length === 1) return `for ${names.join('')}`
  return `for ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
}

export default taskAudienceOf
