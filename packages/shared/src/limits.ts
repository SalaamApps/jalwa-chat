// Limits the backend and the app both enforce. Keep each limit in this one file.

export const MESSAGE_CONTENT_MAX_LENGTH = 10_000

export const FILE_MAX_BYTES = 100 * 1024 * 1024 // 100 MB
export const ATTACHMENTS_PER_MESSAGE_MAX = 10

export const POLL_QUESTION_MAX_LENGTH = 300
export const POLL_OPTION_MAX_LENGTH = 100
export const POLL_OPTIONS_MIN = 2
export const POLL_OPTIONS_MAX = 10

export const QUICK_REACTIONS_MAX = 6

export const FORWARD_ROOMS_MAX = 5

// The most people one task can ask by name. A task for more asks everyone in the room.
export const TODO_CHOSEN_PEOPLE_MAX = 500
