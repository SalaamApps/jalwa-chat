import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { describe, expect, it } from 'vitest'

import { answerActionOf, isAnswered, taskStateOf } from '../src/taskState.ts'

const response = { submitted_at: '2026-11-20T10:00:00.000Z' }
const reviewAt = (reviewed_at: string, verdict: TodoReviewVerdict) => ({ reviewed_at, verdict })

describe('taskStateOf', () => {
  it('should count a review only while it is newer than the response', () => {
    expect(taskStateOf(undefined, undefined)).toBe('not_done')
    expect(taskStateOf(response, undefined)).toBe('done')
    expect(taskStateOf(response, reviewAt('2026-11-20T11:00:00.000Z', TodoReviewVerdict.returned))).toBe('returned')
    expect(taskStateOf(response, reviewAt('2026-11-20T09:00:00.000Z', TodoReviewVerdict.returned))).toBe('done')
  })
})

describe('answerActionOf', () => {
  it('should hand in a hand-in task, take it back until it is reviewed, and hand it in again once sent back', () => {
    expect(answerActionOf(true, 'not_done')).toBe('hand_in')
    expect(answerActionOf(true, 'done')).toBe('take_back')
    expect(answerActionOf(true, TodoReviewVerdict.returned)).toBe('hand_in')
    expect(answerActionOf(true, TodoReviewVerdict.approved)).toBeNull()
  })

  it('should tick a plain task, again once it is sent back, and untick it otherwise', () => {
    expect(answerActionOf(false, 'not_done')).toBe('mark_done')
    expect(answerActionOf(false, TodoReviewVerdict.returned)).toBe('mark_done')
    expect(answerActionOf(false, 'done')).toBe('mark_not_done')
    expect(answerActionOf(false, TodoReviewVerdict.approved)).toBe('mark_not_done')
  })
})

describe('isAnswered', () => {
  it('should count a response sent back as not answered', () => {
    expect(isAnswered('done')).toBe(true)
    expect(isAnswered(TodoReviewVerdict.approved)).toBe(true)
    expect(isAnswered(TodoReviewVerdict.returned)).toBe(false)
    expect(isAnswered('not_done')).toBe(false)
  })
})
