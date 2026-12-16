// The columns a member CSV may have, in any order: what an import reads and an export writes. Owner is only told, as
// an import can't make owners, so it is read past
export const MEMBER_CSV_COLUMNS = [
  'name',
  'email',
  'username',
  'role',
  'guest_until',
  'labels',
  'rooms',
  'looked_after_by',
  'owner',
] as const

// Several labels or rooms to a cell, by name
export const MEMBER_CSV_LIST_SEPARATOR = ';'
