import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { describe, expect, it } from 'vitest'

import taskStatusOf from '../src/tasks/taskStatusOf.ts'

describe('taskStatusOf', () => {
  it('should say where someone is, in the words of each kind of task', () => {
    expect(taskStatusOf(false, 'not_done')).toBe('Not done')
    expect(taskStatusOf(true, 'not_done')).toBe('Not handed in')
    expect(taskStatusOf(false, 'done')).toBe('Done')
    expect(taskStatusOf(true, 'done')).toBe('Handed in')
    expect(taskStatusOf(true, TodoReviewVerdict.approved)).toBe('Approved')
    expect(taskStatusOf(false, TodoReviewVerdict.returned)).toBe('Sent back')
  })
})
