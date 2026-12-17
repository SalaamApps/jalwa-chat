import type { SavedMessageRow } from '../src/queries/selectSavedMessages.ts'
import type { TaskAskedRow, TaskRow } from '../src/queries/selectTasks.ts'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { describe, expect, it } from 'vitest'

import { formatShortWhen } from '../src/dateTime.ts'
import reminderItemsOf, { dayTitleOf } from '../src/reminderItemsOf.ts'
import taskListItemsOf, { waitingCountsOf } from '../src/taskListItemsOf.ts'
import taskSummaryOf from '../src/taskSummaryOf.ts'

const SENT: TaskRow = {
  id: 'sent',
  message_id: 'm-sent',
  room_id: 'science',
  workspace_id: 'north',
  sender_user_id: 'tara',
  due_at: null,
  closed_at: null,
  needs_hand_in: 0,
  content: 'sent',
  room_name: 'Science',
  answered: 0,
  asked: 1,
}

const task = (id: string, extra: Partial<TaskAskedRow> = {}): TaskAskedRow => ({
  ...SENT,
  id,
  message_id: `m-${id}`,
  content: id,
  for_user_id: 'me',
  submitted_at: null,
  verdict: null,
  reviewed_at: null,
  ...extra,
})

const titlesAndKeys = (items: { type: string; key: string }[]) =>
  items.map((item) => (item.type === 'header' ? item.key : `  ${item.key}`))

describe('taskListItemsOf', () => {
  const answered = { submitted_at: '2026-11-20T10:00:00.000Z' }
  const asked = [
    task('tick'),
    task('homework', { needs_hand_in: 1 }),
    task('handed in', { needs_hand_in: 1, ...answered }),
    task('ticked', answered),
    // Sent back after it was answered, so it waits again
    task('redo', { ...answered, verdict: TodoReviewVerdict.returned, reviewed_at: '2026-11-20T11:00:00.000Z' }),
    task('shut', { closed_at: '2026-11-20T12:00:00.000Z' }),
    task('for ali', { for_user_id: 'ali' }),
  ]
  const sent: TaskRow[] = [
    task('mine'),
    task('my closed', { closed_at: '2026-11-20T12:00:00.000Z' }),
    task('my homework', { needs_hand_in: 1 }),
  ]

  it('should put waiting tasks set for the person under To do, and answered and closed ones under Done', () => {
    expect(titlesAndKeys(taskListItemsOf(asked, sent, { kind: 'tasks', side: 'for_you' }))).toEqual([
      'header:To do',
      '  tick:me',
      '  redo:me',
      '  for ali:ali',
      'header:Done',
      '  ticked:me',
      '  shut:me',
    ])
  })

  it('should keep assignments apart, under To hand in and Done', () => {
    expect(titlesAndKeys(taskListItemsOf(asked, sent, { kind: 'assignments', side: 'for_you' }))).toEqual([
      'header:To hand in',
      '  homework:me',
      'header:Done',
      '  handed in:me',
    ])
  })

  it('should count what waits on the person of each kind', () => {
    expect(waitingCountsOf(asked)).toEqual({ tasks: 3, assignments: 1 })
  })

  it('should list what the person set of each kind, open ones first, then closed', () => {
    expect(titlesAndKeys(taskListItemsOf(asked, sent, { kind: 'tasks', side: 'by_you' }))).toEqual([
      'header:Open',
      '  sent:mine',
      'header:Closed',
      '  sent:my closed',
    ])
    expect(titlesAndKeys(taskListItemsOf(asked, sent, { kind: 'assignments', side: 'by_you' }))).toEqual([
      'header:Open',
      '  sent:my homework',
    ])
  })
})

describe('taskSummaryOf', () => {
  it('should say when an open task is due and where it is, and how many answered one sent', () => {
    const now = new Date(2026, 10, 25, 12, 0)
    const due_at = new Date(2026, 10, 27, 9, 0).toISOString()
    const answered = { submitted_at: '2026-11-20T10:00:00.000Z' }
    const sent: TaskRow = { ...SENT, due_at, answered: 2, asked: 5 }

    expect(taskSummaryOf(task('open', { due_at }), now)).toEqual({ isOpen: true, text: 'Due Fri 09:00 · Not done' })
    expect(taskSummaryOf(task('done', { due_at, ...answered }), now)).toEqual({ isOpen: false, text: 'Done' })
    expect(taskSummaryOf(sent, now)).toEqual({ isOpen: true, text: 'Due Fri 09:00 · 2 of 5 done' })
    expect(taskSummaryOf({ ...sent, closed_at: due_at }, now)).toEqual({
      isOpen: false,
      text: 'Closed · 2 of 5 done',
    })
  })
})

const saved = (id: string, remindAt: string | null, completedAt: string | null = null) =>
  ({ id, remind_at: remindAt, completed_at: completedAt, content: id, room_name: 'Science' }) as SavedMessageRow

describe('reminderItemsOf', () => {
  it('should group reminders by day, the soonest first, with done ones last', () => {
    const now = new Date(2026, 10, 25, 12, 0)
    const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 0).toISOString()
    const rows = [
      saved('friday', at(27, 9)),
      saved('no reminder', null),
      saved('later today', at(25, 18)),
      saved('yesterday', at(24, 9)),
      saved('this morning', at(25, 9)),
      saved('tomorrow', at(26, 9)),
      saved('done early', at(20, 9), at(20, 9)),
      saved('done late', at(23, 9), at(23, 9)),
    ]

    expect(titlesAndKeys(reminderItemsOf(rows, now))).toEqual([
      'header:Overdue',
      '  yesterday',
      'header:Today',
      '  this morning',
      '  later today',
      'header:Tomorrow',
      '  tomorrow',
      'header:Friday 27 November',
      '  friday',
      'header:done',
      '  done late',
      '  done early',
    ])
  })

  it('should name a day in another year with its year', () => {
    expect(dayTitleOf(new Date(2027, 0, 4, 9), new Date(2026, 10, 25))).toBe('Monday, 4 January 2027')
  })
})

describe('formatShortWhen', () => {
  it('should give the time today, the day nearby, and the date further off', () => {
    const now = new Date(2026, 10, 25, 12, 0)
    expect(
      [
        new Date(2026, 10, 25, 17, 0),
        new Date(2026, 10, 26, 9, 0),
        new Date(2026, 10, 24, 9, 0),
        new Date(2026, 10, 27, 9, 0),
        new Date(2026, 11, 7, 9, 0),
      ].map((time) => formatShortWhen(time, now)),
    ).toEqual(['17:00', 'Tomorrow 09:00', 'Yesterday 09:00', 'Fri 09:00', '7 Dec 09:00'])
  })
})
