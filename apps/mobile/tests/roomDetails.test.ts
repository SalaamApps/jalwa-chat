import { describe, expect, it } from 'vitest'

import whyHereOf, { isRemovableAlone } from '../src/roomDetails/whyHereOf.ts'

describe('whyHereOf', () => {
  const names = { labelNameOf: (id: string) => (id === 'pupil' ? 'Pupil' : 'Staff'), nameOf: () => 'Ali Khan' }
  const source = (userId: string, kind: string, extra: { label_id?: string; linked_user_id?: string } = {}) => ({
    user_id: userId,
    source: kind,
    label_id: extra.label_id ?? null,
    linked_user_id: extra.linked_user_id ?? null,
  })

  it('should say each way someone came, a label first, and nothing for someone else', () => {
    const sources = [
      source('sam', 'direct'),
      source('sam', 'label', { label_id: 'pupil' }),
      source('priya', 'linked', { linked_user_id: 'ali' }),
      source('olivia', 'workspace'),
      source('mo', 'posted'),
      source('sam', 'unknown-kind'),
    ]
    expect(whyHereOf(sources, 'sam', names)).toBe('Came with the Pupil label · Added')
    expect(whyHereOf(sources, 'priya', names)).toBe('Looks after Ali Khan')
    expect(whyHereOf(sources, 'olivia', names)).toBe('The whole workspace is in this room')
    expect(whyHereOf(sources, 'mo', names)).toBe('Wrote here')
    expect(whyHereOf(sources, 'tara', names)).toBe('')
  })
})

describe('isRemovableAlone', () => {
  it('should let someone added or who wrote here be removed, and not someone who came another way too', () => {
    const sources = [
      { user_id: 'sam', source: 'direct', label_id: null, linked_user_id: null },
      { user_id: 'sam', source: 'label', label_id: 'pupil', linked_user_id: null },
      { user_id: 'mo', source: 'direct', label_id: null, linked_user_id: null },
      { user_id: 'mo', source: 'posted', label_id: null, linked_user_id: null },
      { user_id: 'olivia', source: 'workspace', label_id: null, linked_user_id: null },
    ]
    expect(['sam', 'mo', 'olivia', 'nobody'].map((userId) => isRemovableAlone(sources, userId))).toEqual([
      false,
      true,
      false,
      true,
    ])
  })
})
