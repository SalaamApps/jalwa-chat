export enum DevicePlatform {
  ios = 'ios',
  android = 'android',
}

// What went wrong on a phone, as it reports it, for an admin working out why someone misses messages
export enum DeviceProblemKind {
  crash = 'crash',
  sync = 'sync',
  pushToken = 'push_token',
}

// keep in sync with the length the backend accepts
export const DEVICE_PROBLEM_MESSAGE_MAX_LENGTH = 300
// The most a phone sends at once, and the most kept for each device
export const DEVICE_PROBLEMS_MAX = 20
