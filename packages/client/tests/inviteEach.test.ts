import { describe, expect, it } from 'vitest'

import { emailListProblemOf, inviteEach, refusalWordsOf } from '../src/inviteEach.ts'

class LimitError extends Error {}

const sendRefusing =
  (refusals: Record<string, Error>) =>
  async (email: string): Promise<void> => {
    await Promise.resolve()
    const refusal = refusals[email]
    if (refusal) throw refusal
  }

describe('inviteEach', () => {
  it('should send the rest when one is refused, and say which went', async () => {
    const send = sendRefusing({ 'b@x.com': new Error('Already in the workspace.') })

    const result = await inviteEach(['a@x.com', 'b@x.com', 'c@x.com'], send, { isStopping: () => false })

    expect(result.invited).toEqual(['a@x.com', 'c@x.com'])
    expect(result.refused).toEqual(['b@x.com'])
    expect(refusalWordsOf(result, 'Already in the workspace.')).toBe(
      '2 sent. Couldn’t invite b@x.com: Already in the workspace.',
    )
  })

  it('should stop at a refusal every address would get, counting the rest as refused', async () => {
    const limit = new LimitError('Too many invites today.')
    const sent: string[] = []
    const send = async (email: string) => {
      sent.push(email)
      await sendRefusing({ 'b@x.com': limit })(email)
    }

    const result = await inviteEach(['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com'], send, {
      isStopping: (error) => error instanceof LimitError,
    })

    expect(sent).toEqual(['a@x.com', 'b@x.com'])
    expect(result.refused).toEqual(['b@x.com', 'c@x.com', 'd@x.com'])
    expect(result.stopError).toBe(limit)
    expect(refusalWordsOf(result, limit.message)).toBe('1 sent. Couldn’t invite 3 of them: Too many invites today.')
  })

  it('should send nothing more once the screen has gone', async () => {
    let isGone = false
    const send = async () => {
      await Promise.resolve()
      isGone = true
    }

    const result = await inviteEach(['a@x.com', 'b@x.com'], send, {
      isStopping: () => false,
      isCancelled: () => isGone,
    })

    expect(result.invited).toEqual(['a@x.com'])
  })
})

describe('emailListProblemOf', () => {
  it('should name what isn’t an address, an empty list and too many', () => {
    expect(emailListProblemOf({ emails: ['a@x.com'], invalid: ['b@x'] })).toBe('Check b@x: it isn’t an email address.')
    expect(emailListProblemOf({ emails: [], invalid: [] })).toBe('Type or paste at least one email address.')
    expect(emailListProblemOf({ emails: Array.from({ length: 51 }, (_, i) => `${i}@x.com`), invalid: [] })).toBe(
      'Invite up to 50 people at once.',
    )
    expect(emailListProblemOf({ emails: ['a@x.com'], invalid: [] })).toBeNull()
  })
})
