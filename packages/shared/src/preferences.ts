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
