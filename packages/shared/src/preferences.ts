// On synced tables, so these only grow. The app treats a value it does not know as the default.

export enum NotificationLevel {
  all = 'all',
  mentions = 'mentions',
  none = 'none',
}

export enum DigestFrequency {
  off = 'off',
  daily = 'daily',
}

// How the person orders their lists. Null on the row means the first of each
export enum RoomSort {
  recent = 'recent',
  name = 'name',
}

export enum SavedSort {
  newest = 'newest',
  oldest = 'oldest',
}

export enum TaskSort {
  due = 'due',
  newest = 'newest',
}
