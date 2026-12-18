import { DEVICE_PROBLEM_MESSAGE_MAX_LENGTH, DEVICE_PROBLEMS_MAX, DeviceProblemKind } from '@jalwa/shared/devices'
import Constants from 'expo-constants'
import { File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'

type PendingProblem = {
  kind: DeviceProblemKind
  message: string
  appVersion: string
  occurredAt: string
  // The account it happened in, or null for the whole app, as a crash is, which goes to every account's device row
  userId: string | null
  // The accounts it has reached, for one that goes to all of them
  sentTo: string[]
}

export type ProblemReport = Pick<PendingProblem, 'kind' | 'message' | 'appVersion' | 'occurredAt'>
// Resolves to false for an account the backend has no device row for yet, whose problems wait
type Send = (userId: string, problems: ProblemReport[]) => Promise<boolean>

const file = new File(Paths.document, 'problem-reports.json')
// Written at once as the app goes down after an error, which a file write can't promise
const CRASH_KEY = 'jalwa.crash'
// The same problem again within this is left out, as a failing sync reports on every retry
const REPEAT_QUIET_MS = 60 * 60 * 1000 // 1 hour
const REPEATS_REMEMBERED_MAX = 100

const lastReportedAt = new Map<string, number>()
let pending: PendingProblem[] | null = null

const save = async (problems: PendingProblem[]) => {
  pending = problems.slice(-DEVICE_PROBLEMS_MAX)
  try {
    await file.write(JSON.stringify(pending))
  } catch (error) {
    console.warn('[PROBLEMS] Could not keep the problems', error)
  }
}

const readPending = () => {
  if (pending) return pending
  try {
    pending = file.exists ? (JSON.parse(file.textSync()) as PendingProblem[]) : []
  } catch {
    // Unreadable: the problems in it are lost, which only means an admin sees fewer
    pending = []
  }

  // Into the file before it leaves the keychain, so a crash straight after launching can't lose the one before
  const crash = SecureStore.getItem(CRASH_KEY)
  if (crash) {
    void save([...pending, JSON.parse(crash) as PendingProblem]).then(() =>
      SecureStore.deleteItemAsync(CRASH_KEY).catch((error: unknown) => {
        console.warn('[PROBLEMS] Could not clear the crash', error)
      }),
    )
  }
  return pending
}

/**
 * The error in words an admin may read, without what could be someone's data or a secret: addresses, quoted text,
 * ids and long numbers. Never empty, as the backend refuses an empty message.
 */
const messageOf = (kind: DeviceProblemKind, error: unknown) => {
  const words = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  const scrubbed = words
    .replace(/\b\w+:\/\/\S+/g, '<address>')
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '"…"')
    .replace(/\b[\da-f-]{16,}\b/gi, '<id>')
    .replace(/\d{5,}/g, '<number>')
    .trim()
  return (scrubbed || kind).slice(0, DEVICE_PROBLEM_MESSAGE_MAX_LENGTH)
}

const problemOf = (kind: DeviceProblemKind, error: unknown, userId: string | null): PendingProblem => ({
  kind,
  message: messageOf(kind, error),
  appVersion: Constants.expoConfig?.version ?? '0.0.0',
  occurredAt: new Date().toISOString(),
  userId,
  sentTo: [],
})

/**
 * Keeps something that went wrong, to send with the next device registration, so an admin can see on the person's
 * page why they may be missing messages. Leaves out the same problem again within the hour.
 */
export const reportProblem = (
  kind: DeviceProblemKind,
  error: unknown,
  { userId = null }: { userId?: string | null } = {},
) => {
  const problem = problemOf(kind, error, userId)
  const key = `${kind}|${userId}|${problem.message}`
  const now = Date.now()
  if (now - (lastReportedAt.get(key) ?? 0) < REPEAT_QUIET_MS) return
  if (lastReportedAt.size >= REPEATS_REMEMBERED_MAX) lastReportedAt.clear()
  lastReportedAt.set(key, now)

  void save([...readPending(), problem])
}

/**
 * Remembers the error the app is going down with, at once, for the next launch to send. Calls the handler React Native
 * had, which shows the red screen in development and closes the app in a release.
 */
export const catchCrashes = () => {
  const previous = ErrorUtils.getGlobalHandler()
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (isFatal) {
      try {
        SecureStore.setItem(CRASH_KEY, JSON.stringify(problemOf(DeviceProblemKind.crash, error, null)))
      } catch {
        // Nothing more can be done as the app goes down
      }
    }
    previous(error, isFatal)
  })
}

/**
 * Sends what went wrong to each account on the phone, as its device row's problems: the account's own and the whole
 * app's. A problem stays until every account on the phone it is for has it, so one that fails, or has no device row
 * yet, gets it later. An account's problem goes when the account leaves the phone.
 */
export const sendProblems = async (userIds: string[], send: Send) => {
  const problems = readPending()
  if (problems.length === 0 || userIds.length === 0) return

  for (const userId of userIds) {
    const forThem = problems.filter(
      (problem) => (problem.userId === null || problem.userId === userId) && !problem.sentTo.includes(userId),
    )
    if (forThem.length === 0) continue

    try {
      const isSent = await send(
        userId,
        forThem.map(({ kind, message, appVersion, occurredAt }) => ({ kind, message, appVersion, occurredAt })),
      )
      if (isSent) for (const problem of forThem) problem.sentTo.push(userId)
    } catch (error) {
      console.warn('[PROBLEMS] Could not send the problems', error)
    }
  }

  await save(
    problems.filter((problem) =>
      problem.userId === null
        ? !userIds.every((userId) => problem.sentTo.includes(userId))
        : userIds.includes(problem.userId) && !problem.sentTo.includes(problem.userId),
    ),
  )
}
