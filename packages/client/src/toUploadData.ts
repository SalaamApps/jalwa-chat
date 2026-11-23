// Columns SQLite holds as 1 or 0, and as JSON text, that the upload endpoint reads as booleans and arrays
const BOOLEAN_COLUMNS: Record<string, string[]> = {
  room_preference: ['pinned', 'hidden', 'marked_unread'],
  poll: ['allows_multiple'],
  todo: ['needs_hand_in'],
}
const JSON_COLUMNS: Record<string, string[]> = {
  poll: ['options'],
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
    if (typeof converted[name] === 'string') converted[name] = JSON.parse(converted[name])
  }
  return converted
}

export default toUploadData
