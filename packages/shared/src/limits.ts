// Limits the backend and the app both enforce. Keep each limit in this one file.

export const SIGN_IN_CODE_LENGTH = 6
export const SIGN_IN_CODE_LIFETIME_MS = 10 * 60 * 1000 // 10 mins

// How long someone has to change their mind after asking to delete their account, by signing in and keeping it
export const ACCOUNT_DELETION_DELAY_DAYS = 30
export const EMAIL_MAX_LENGTH = 254

export const MESSAGE_CONTENT_MAX_LENGTH = 10_000

export const FILE_MAX_BYTES = 100 * 1024 * 1024 // 100 MB
export const ATTACHMENTS_PER_MESSAGE_MAX = 10
// A voice note's waveform is up to this many peaks, each from 0 to 255
export const WAVEFORM_PEAKS_MAX = 128

export const POLL_QUESTION_MAX_LENGTH = 300
export const POLL_OPTION_MAX_LENGTH = 100
export const POLL_OPTIONS_MIN = 2
export const POLL_OPTIONS_MAX = 10

export const EVENT_TITLE_MAX_LENGTH = 200
export const EVENT_LOCATION_MAX_LENGTH = 200
// The most reminders one event sends before it starts
export const EVENT_REMINDERS_MAX = 4

export const QUICK_REACTIONS_MAX = 6

export const FORWARD_ROOMS_MAX = 5
// The most messages forwarded together, picked by selecting them
export const FORWARD_MESSAGES_MAX = 30

// The most people one task can ask by name. A task for more asks everyone in the room.
export const TODO_CHOSEN_PEOPLE_MAX = 500

// The most people one bulk change takes, in one request, so the whole change is taken or none of it
export const BULK_CHANGE_PEOPLE_MAX = 10_000

// A room list is grouped by up to this many label groups
export const GROUPING_GROUPS_MAX = 3

// The most labels a person can keep as chips across the top of their room list
export const CHIP_LABELS_MAX = 20

// A password someone chooses for themselves, in place of the one on their sign-in slip
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 200
