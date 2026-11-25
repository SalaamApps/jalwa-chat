import { describe, expect, it } from 'vitest'

import pollProblemOf from '../src/tasks/pollProblemOf.ts'

describe('pollProblemOf', () => {
  it('should let a poll with a question and two answers go, leaving blank ones out', () => {
    expect(pollProblemOf('Which day?', ['Monday', ' Tuesday ', ''])).toBe(null)
  })

  it('should say what is missing or wrong', () => {
    expect(pollProblemOf(' ', ['A', 'B'])).toBe('Write the question.')
    expect(pollProblemOf('Which day?', ['Monday', ''])).toBe('Give at least 2 answers.')
    expect(pollProblemOf('Which day?', ['Monday', 'monday'])).toBe('Give each answer once.')
    expect(pollProblemOf('Which day?', ['Monday', 'x'.repeat(101)])).toBe('Keep each answer to 100 characters.')
  })
})
