import { DEVICE_PROBLEM_MESSAGE_MAX_LENGTH, DEVICE_PROBLEMS_MAX, DeviceProblemKind } from '@jalwa/shared/devices'
import { File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'

type PendingProblem = {
  kind: DeviceProblemKind
  message: string
  occurredAt: string
  // The account it happened in, or null for the whole app, as a crash is, which goes to every account's device row
  userId: string | null
  // The accounts it has reached, for one that goes to all of them
  sentTo: string[]
}

type Send = (userId: string, problems: Pick<PendingProblem, 'kind' | 'message' | 'occurredAt'>[]) => Promise<void>

const file = new File(Paths.document, 'problem-reports.json')
// Written at once as the app goes down after an error, which a file write can't promise
const CRASH_KEY = 'jalwa.crash'
// The same problem again within this is left out, as a failing sync reports on every retry
const REPEAT_QUIET_MS = 60 * 60 * 1000 // 1 hour

const lastReportedAt = new Map<string, number>()
let pending: PendingProblem[] | null = null

const readPending = () => {
  if (pending) return pending
  try {
    pending = file.exists ? (JSON.parse(file.textSync()) as PendingProblem[]) : []
  } catch {
    // Unreadable: the problems in it are lost, which only means an admin sees fewer
    pending = []
  }

  const crash = SecureStore.getItem(CRASH_KEY)
  if (crash) {
    pending.push(JSON.parse(crash) as PendingProblem)
    SecureStore.deleteItemAsync(CRASH_KEY).catch((error: unknown) => {
      console.warn('[PROBLEMS] Could not clear the crash', error)
    })
  }
  return pending
}

const save = (problems: PendingProblem[]) => {
  pending = problems.slice(-DEVICE_PROBLEMS_MAX)
  file.write(JSON.stringify(pending)).catch((error: unknown) => {
    console.warn('[PROBLEMS] Could not keep the problems', error)
  })
}

const problemOf = (kind: DeviceProblemKind, error: unknown, userId: string | null): PendingProblem => ({
  kind,
  message: (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(
    0,
    DEVICE_PROBLEM_MESSAGE_MAX_LENGTH,
  ),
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
  lastReportedAt.set(key, now)

  save([...readPending(), problem])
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
 * app's. A problem stays until every account it is for has it, so a send that fails is tried with the next.
 */
export const sendProblems = async (userIds: string[], send: Send) => {
  const problems = readPending()
  if (problems.length === 0) return

  for (const userId of userIds) {
    const forThem = problems.filter(
      (problem) => (problem.userId === null || problem.userId === userId) && !problem.sentTo.includes(userId),
    )
    if (forThem.length === 0) continue

    try {
      await send(
        userId,
        forThem.map(({ kind, message, occurredAt }) => ({ kind, message, occurredAt })),
      )
      for (const problem of forThem) problem.sentTo.push(userId)
    } catch (error) {
      console.warn('[PROBLEMS] Could not send the problems', error)
    }
  }

  // An account's own problem goes once it has it, and the app's once every account here has it
  save(
    problems.filter((problem) =>
      problem.userId === null
        ? !userIds.every((userId) => problem.sentTo.includes(userId))
        : !problem.sentTo.includes(problem.userId) && userIds.includes(problem.userId),
    ),
  )
}
