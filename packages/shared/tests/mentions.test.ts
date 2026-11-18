import { describe, expect, it } from 'vitest'

import { findMentions, neutraliseGroupMentions } from '../src/mentions.ts'

const JANE = '0195f0a2-5c3e-7d41-9a2b-3c4d5e6f7a8b'
const SAM = '0195f0a2-5c3e-7d41-9a2b-3c4d5e6f7a8c'

describe('findMentions', () => {
  it('should find each person once, in lower case, and the group mentions', () => {
    expect(findMentions(`<@${JANE.toUpperCase()}> and <@${SAM}>, <@${JANE}> <!important>`)).toEqual({
      userIds: [JANE, SAM],
      all: false,
      important: true,
    })
  })

  it('should ignore text that only looks like a mention', () => {
    expect(findMentions('@all <@not-an-id> <@ 1234>')).toEqual({ userIds: [], all: false, important: false })
  })
})

describe('neutraliseGroupMentions', () => {
  it('should turn group mentions into text and leave people', () => {
    expect(neutraliseGroupMentions(`<!all> <!important> <@${JANE}>`)).toBe(`@all @important <@${JANE}>`)
  })
})
