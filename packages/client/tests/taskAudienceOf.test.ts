import { describe, expect, it } from 'vitest'

import taskAudienceOf from '../src/taskAudienceOf.ts'

const NAMES: Record<string, string> = { sam: 'Sam Patel', ali: 'Ali Khan', gina: 'Gina Garcia', mo: 'Mo Rahman' }
const options = { userId: 'me', nameOf: (userId: string) => NAMES[userId] ?? 'Someone' }

describe('taskAudienceOf', () => {
  it('should name who a task asks, counting past three, and say nothing for everyone', () => {
    expect(taskAudienceOf(null, options)).toBeNull()
    expect(taskAudienceOf('[]', options)).toBeNull()
    expect(taskAudienceOf('["sam"]', options)).toBe('for Sam Patel')
    expect(taskAudienceOf('["me","sam"]', options)).toBe('for you and Sam Patel')
    expect(taskAudienceOf('["sam","ali","gina"]', options)).toBe('for Sam Patel, Ali Khan and Gina Garcia')
    expect(taskAudienceOf('["sam","ali","gina","mo"]', options)).toBe(
      'for Sam Patel, Ali Khan, Gina Garcia and 1 other',
    )
  })
})
