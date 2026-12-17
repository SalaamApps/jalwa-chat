// Columns SQLite holds as 1 or 0, and as JSON text, that the upload endpoint reads as booleans and arrays
export const BOOLEAN_COLUMNS: Record<string, string[]> = {
  room_preference: ['pinned', 'hidden', 'marked_unread'],
  poll: ['allows_multiple', 'asks_votes'],
  calendar_event: ['reminds_everyone'],
  todo: ['needs_hand_in'],
}
export const JSON_COLUMNS: Record<string, string[]> = {
  attachment: ['waveform'],
  poll: ['options', 'chosen_user_ids'],
  calendar_event: ['reminder_minutes'],
  poll_vote: ['option_ids'],
  todo: ['chosen_user_ids'],
  user_preference: ['quick_reactions', 'grouping_group_ids', 'chip_label_ids'],
}

/**
 * Turns a local write's columns back into the shapes the upload endpoint checks, since SQLite stores booleans as
 * numbers and arrays as text.
 *
 * @example
 * toUploadData('poll', { allows_multiple: 1, options: '[]' }) // { allows_multiple: true, options: [] }
 */
const toUploadData = (
  table: string,
  data: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined => {
  if (!data) return data

  const converted = { ...data }
  for (const name of BOOLEAN_COLUMNS[table] ?? []) {
    if (typeof converted[name] === 'number') converted[name] = converted[name] === 1
  }
  for (const name of JSON_COLUMNS[table] ?? []) {
    const value = converted[name]
    if (typeof value !== 'string') continue
    // A value that is not JSON goes as it is, so the backend refuses that write rather than the queue sticking on it
    try {
      converted[name] = JSON.parse(value)
    } catch {
      converted[name] = value
    }
  }
  return converted
}

export default toUploadData
