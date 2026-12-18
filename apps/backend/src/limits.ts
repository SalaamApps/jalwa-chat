// Limits the backend enforces. Limits the app also needs live in @jalwa/shared/limits.

// Every request but an upload batch, which has its own limit in @jalwa/shared
export const REQUEST_BODY_MAX_BYTES = 1024 * 1024 // 1 MB

export const SIGN_IN_CODE_REQUESTS_PER_EMAIL = { limit: 5, windowMs: 15 * 60 * 1000 } // 5 every 15 mins
// A school's staff and pupils often share one public address, so the limits per IP leave room for a whole year group or
// staff room signing in at once. The limits per address and per account are what stop guessing.
export const SIGN_IN_CODE_REQUESTS_PER_IP = { limit: 200, windowMs: 15 * 60 * 1000 } // 200 every 15 mins
// Each request emails an address, so one client cannot send enough codes in a day to get the server's email blocked
export const SIGN_IN_CODE_REQUESTS_PER_IP_PER_DAY = { limit: 1000, windowMs: 24 * 60 * 60 * 1000 } // 1,000 a day
export const SIGN_IN_ATTEMPTS_PER_IP = { limit: 1500, windowMs: 15 * 60 * 1000 } // 1,500 every 15 mins
// Each attempt counts, right or wrong. Someone guessing can ask for codes too, so a guess may match any of about 4
// live codes. The daily limit holds the chance of guessing into an address to about 1 in 8,000 a day.
export const SIGN_IN_ATTEMPTS_PER_EMAIL = { limit: 10, windowMs: 15 * 60 * 1000 } // 10 every 15 mins
// Passcode tries for one web session; a school shares one public address, so the limit is per session
export const UNLOCK_ATTEMPTS_PER_SESSION = { limit: 10, windowMs: 15 * 60 * 1000 } // 10 every 15 mins
export const SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY = { limit: 30, windowMs: 24 * 60 * 60 * 1000 } // 30 a day
// Each code emails an address a managed account names, so one account cannot keep emailing other people
export const DIGEST_EMAIL_CODES_PER_USER_PER_DAY = { limit: 10, windowMs: 24 * 60 * 60 * 1000 } // 10 a day

// Open sign-up lets anyone signed in create an organisation, so one account cannot create them without end
export const ORGANISATIONS_CREATED_PER_USER = { limit: 5, windowMs: 24 * 60 * 60 * 1000 } // 5 a day

export const INVITE_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
export const INVITES_PER_WORKSPACE = { limit: 500, windowMs: 24 * 60 * 60 * 1000 } // 500 a day
export const INVITES_PER_INVITER = { limit: 200, windowMs: 24 * 60 * 60 * 1000 } // 200 a day
// Open sign-up lets anyone make workspaces, so an address cannot be flooded with invites from many of them
export const INVITES_PER_ADDRESS = { limit: 5, windowMs: 24 * 60 * 60 * 1000 } // 5 a day

export const MANAGED_PASSWORD_LENGTH = 10
export const PASSWORD_SIGN_INS_PER_ACCOUNT = { limit: 10, windowMs: 15 * 60 * 1000 } // 10 every 15 mins
export const PASSWORD_SIGN_INS_PER_IP = { limit: 1500, windowMs: 15 * 60 * 1000 } // 1,500 every 15 mins

export const BLOCKED_WORDS_MAX_COUNT = 1000
export const BLOCKED_WORD_MAX_LENGTH = 50

// How long after asking for an upload URL a device has to finish uploading, before an attachment naming the file is
// rejected rather than tried again
export const FILE_UPLOAD_WAIT_MS = 60 * 60 * 1000 // 1 hour
// How long after a message was written its file may still have no upload URL asked for, as the phone wrote it offline
export const FILE_REQUEST_WAIT_MS = 7 * 24 * 60 * 60 * 1000 // 1 week
export const FILE_UPLOADS_PER_USER = { limit: 300, windowMs: 60 * 60 * 1000 } // 300 an hour

// A local transaction that fails unexpectedly this often, over at least this long, is parked as a rejected write
export const UPLOAD_PARK_AFTER_FAILURES = 5
export const UPLOAD_PARK_AFTER_MS = 10 * 60 * 1000 // 10 mins
export const WRITE_REJECTION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
export const UPLOAD_ENTRIES_PER_USER = { limit: 5000, windowMs: 60 * 1000 } // 5,000 a minute

// The longest a room's auto-delete can keep a message: a year
export const ROOM_AUTO_DELETE_HOURS_MAX = 24 * 365

// How long an organisation's archive may keep what messages said: a month to ten years
export const ARCHIVE_RETENTION_DAYS_MIN = 30
export const ARCHIVE_RETENTION_DAYS_MAX = 3650

// The most people one CSV import brings in
export const MEMBER_IMPORT_ROWS_MAX = 1000
// How many of a workspace's latest imports its import page lists
export const MEMBER_IMPORTS_LISTED = 20
// Audit events on one page of a workspace's activity log
export const ACTIVITY_PAGE_SIZE = 100
export const MEMBER_IMPORTS_PER_WORKSPACE = { limit: 5, windowMs: 24 * 60 * 60 * 1000 } // 5 a day

// PowerSync fails a whole sync past 1,000 buckets on one connection, so someone at this many raises an alert
export const BUCKETS_PER_CONNECTION_ALERT = 800
// An organisation storing more than this in a day raises an alert
export const STORAGE_GROWTH_PER_DAY_ALERT_BYTES = 5 * 1024 * 1024 * 1024 // 5 GB
// A phone sends its problems as it opens, so this is only reached by one stuck in a loop
export const DEVICE_PROBLEM_REPORTS_PER_SESSION = { limit: 30, windowMs: 60 * 60 * 1000 } // 30 an hour
// One nudge to a person a while, so it keeps meaning something, and a cap on how many someone sends
export const NUDGES_PER_PERSON = { limit: 1, windowMs: 10 * 60 * 1000 } // 1 every 10 mins
export const NUDGES_PER_SENDER = { limit: 30, windowMs: 60 * 60 * 1000 } // 30 an hour
