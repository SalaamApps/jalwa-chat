// A room's task flag turns red this long before its soonest task is due
export const TASK_DUE_SOON_MS = 2 * 60 * 60 * 1000 // 2 hours

/** When a room's task flag turns red, or null for a task with no due date. */
export const dueSoonFrom = (dueAt: string | null): Date | null =>
  dueAt ? new Date(new Date(dueAt).getTime() - TASK_DUE_SOON_MS) : null

/** Whether a room's soonest waiting task is due within two hours, or overdue. */
const isTaskDueSoon = (dueAt: string | null, now: Date): boolean => {
  const from = dueSoonFrom(dueAt)
  return from !== null && from <= now
}

export default isTaskDueSoon
