import { compareAppVersions } from '@jalwa/shared/appVersions'
import { type DevicePlatform, DeviceProblemKind } from '@jalwa/shared/devices'

// What went wrong on a phone lately, as it reported it
export type DeviceProblem = {
  kind: DeviceProblemKind
  message: string
  app_version: string
  occurred_at: string
}

// An install of the app someone is signed in on, as GET /workspaces/:id/members/:userId/devices gives it, for admins
export type MemberDevice = {
  id: string
  platform: DevicePlatform
  app_version: string
  notifications_allowed: boolean
  has_push_token: boolean
  created_at: string
  last_seen_at: string
  // Missing from a backend older than the app, as an update can reach phones first
  problems?: DeviceProblem[]
}

export type MemberDevices = {
  devices: MemberDevice[]
  // The newest version anyone in the workspace runs, by platform
  newestVersions: Partial<Record<DevicePlatform, string | null>>
}

export type StatusCheck = {
  label: string
  tone: 'good' | 'warning' | 'bad'
  detail: string
}

const HOUR_MS = 60 * 60 * 1000
// The pilot's timings: green up to 10 hours since a phone last opened Jalwa, orange up to 36, red after
const SEEN_LATELY_MS = 10 * HOUR_MS
const SEEN_A_WHILE_AGO_MS = 36 * HOUR_MS

const sinceWordsOf = (ms: number) => {
  const hours = Math.floor(ms / HOUR_MS)
  if (hours === 0) return 'within the hour'
  if (hours < 48) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  return `${Math.floor(hours / 24)} days ago`
}

const PROBLEM_WORDS = {
  [DeviceProblemKind.crash]: 'The app closed after an error',
  [DeviceProblemKind.sync]: 'Couldn’t sync',
  [DeviceProblemKind.pushToken]: 'Couldn’t set up notifications',
} satisfies Record<DeviceProblemKind, string>

export const problemWordsOf = (kind: DeviceProblemKind) => PROBLEM_WORDS[kind]

// How long ago a problem was, such as "3 hours ago"
export const problemWhenOf = (problem: DeviceProblem, now = Date.now()) =>
  sinceWordsOf(now - Date.parse(problem.occurred_at))

const TONE_ORDER = { bad: 0, warning: 1, good: 2 } satisfies Record<StatusCheck['tone'], number>

export const isBehind = (device: MemberDevice, newestVersions: MemberDevices['newestVersions']) => {
  const newest = newestVersions[device.platform]
  return newest ? compareAppVersions(device.app_version, newest) < 0 : false
}

// When a phone of theirs last opened Jalwa, as a check: green within 10 hours, orange within 36, red after
export const seenCheckOf = (devices: MemberDevice[], now = Date.now()): StatusCheck => {
  if (devices.length === 0) {
    return { label: 'Has the app', tone: 'bad', detail: 'Hasn’t signed in to the app on a phone' }
  }

  const sinceSeenMs = now - Math.max(...devices.map((device) => Date.parse(device.last_seen_at)))
  let tone: StatusCheck['tone'] = 'bad'
  if (sinceSeenMs <= SEEN_LATELY_MS) tone = 'good'
  else if (sinceSeenMs <= SEEN_A_WHILE_AGO_MS) tone = 'warning'
  return { label: 'Seen lately', tone, detail: `Opened Jalwa ${sinceWordsOf(sinceSeenMs)}` }
}

// Anything their phones reported going wrong in the last week, which the backend gives
const problemsCheckOf = (devices: MemberDevice[]): StatusCheck => {
  const problems = devices.flatMap((device) => device.problems ?? [])
  if (problems.length === 0) return { label: 'No problems in the app', tone: 'good', detail: 'None reported this week' }

  const kinds = [...new Set(problems.map((problem) => problemWordsOf(problem.kind)))]
  return {
    label: 'No problems in the app',
    tone: 'warning',
    detail: `${problems.length === 1 ? '1 problem' : `${problems.length} problems`} this week: ${kinds.join(', ')}`,
  }
}

/**
 * Whether someone will get messages, as a list an admin can go down, the most serious problem first: they have the app,
 * notifications are on, a phone opened Jalwa lately (green within 10 hours, orange within 36, red after), the app is up
 * to date, nothing went wrong in the app this week, and they have an email address for the daily email of unread messages, a backup to notifications. Someone
 * with no app gets no checks of their phones, as those follow from it.
 */
export const statusChecklistOf = (
  { devices, newestVersions }: MemberDevices,
  { hasEmail, now = Date.now() }: { hasEmail: boolean; now?: number },
): StatusCheck[] => {
  const email: StatusCheck = hasEmail
    ? { label: 'Email added', tone: 'good', detail: 'Can get a daily email of unread messages' }
    : { label: 'Email added', tone: 'warning', detail: 'No email address for a daily email of unread messages' }
  if (devices.length === 0) return [seenCheckOf(devices, now), email]

  const pushable = devices.filter((device) => device.notifications_allowed && device.has_push_token)
  const behind = devices.filter((device) => isBehind(device, newestVersions))

  const phones = devices.length === 1 ? '1 phone' : `${devices.length} phones`

  const checks: StatusCheck[] = [
    { label: 'Has the app', tone: 'good', detail: `Signed in on ${phones}` },
    pushable.length > 0
      ? { label: 'Notifications on', tone: 'good', detail: `On ${pushable.length} of ${phones}` }
      : { label: 'Notifications on', tone: 'bad', detail: 'Off, so they aren’t told of new messages' },
    seenCheckOf(devices, now),
    behind.length === 0
      ? { label: 'App up to date', tone: 'good', detail: 'On the newest version' }
      : {
          label: 'App up to date',
          tone: 'warning',
          detail:
            behind.length === 1 ? '1 phone runs an older version' : `${behind.length} phones run an older version`,
        },
    problemsCheckOf(devices),
    email,
  ]
  return checks.sort((first, second) => TONE_ORDER[first.tone] - TONE_ORDER[second.tone])
}
