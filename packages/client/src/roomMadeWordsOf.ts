import { formatDay } from './dateTime.ts'

/**
 * "Made on 3 March 2026 by Adam Adeyemi", for the people who run a room. Without "by" when the maker is gone or
 * unknown to the device, and null until the room's row has its date.
 */
const roomMadeWordsOf = (createdAt: string | null, makerName: string | null): string | null => {
  if (!createdAt) return null
  const made = `Made on ${formatDay(new Date(createdAt))}`
  return makerName ? `${made} by ${makerName}` : made
}

export default roomMadeWordsOf
