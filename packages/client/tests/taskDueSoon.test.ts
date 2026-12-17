import { describe, expect, it } from 'vitest'

import nextRoomListChangeOf from '../src/nextRoomListChangeOf.ts'
import isTaskDueSoon from '../src/taskDueSoon.ts'

describe('isTaskDueSoon', () => {
  it('should turn red two hours before the due time, and stay red once it is overdue', () => {
    const now = new Date('2026-11-20T09:00:00Z')

    expect(isTaskDueSoon(null, now)).toBe(false)
    expect(isTaskDueSoon('2026-11-20T11:01:00Z', now)).toBe(false)
    expect(isTaskDueSoon('2026-11-20T11:00:00Z', now)).toBe(true)
    expect(isTaskDueSoon('2026-11-19T09:00:00Z', now)).toBe(true)
  })
})

describe('nextRoomListChangeOf', () => {
  it('should wake for the soonest mute to end or flag to turn red, and not for what has passed', () => {
    const now = new Date('2026-11-20T09:00:00Z')
    const room = { muted_until: null, waiting_tasks: 1, waiting_task_due_at: null }

    expect(nextRoomListChangeOf([room], now)).toBeNull()
    expect(
      nextRoomListChangeOf(
        [
          { ...room, muted_until: '2026-11-20T15:00:00Z' },
          { ...room, waiting_task_due_at: '2026-11-20T14:00:00Z' },
          { ...room, waiting_task_due_at: '2026-11-20T10:00:00Z' },
          { ...room, waiting_tasks: 0, waiting_task_due_at: '2026-11-20T11:30:00Z' },
        ],
        now,
      ),
    ).toEqual(new Date('2026-11-20T12:00:00Z'))
  })
})
