import { describe, expect, it } from 'vitest'

import censorText from '../../../../src/domains/safety/censorText.ts'
import normaliseWord from '../../../../src/domains/safety/normaliseWord.ts'

const words = (...list: string[]) => new Set(list.map(normaliseWord))

describe('censorText', () => {
  it('should replace a blocked word with asterisks of the same length', () => {
    expect(censorText('That is bad news', words('bad'))).toBe('That is *** news')
  })

  it('should ignore case and accents in both the text and the list', () => {
    expect(censorText('BAD Bäd bád', words('bad'))).toBe('*** *** ***')
    expect(censorText('naive', words('naïve'))).toBe('*****')
  })

  it('should match whole words only', () => {
    expect(censorText('badge abad bad', words('bad'))).toBe('badge abad ***')
  })

  it('should keep punctuation around a blocked word', () => {
    expect(censorText('Bad! (bad) "bad".', words('bad'))).toBe('***! (***) "***".')
  })

  it('should treat a word with an apostrophe as one word', () => {
    expect(censorText("don't do", words('don'))).toBe("don't do")
  })

  it('should censor words in any script', () => {
    expect(censorText('это плохо', words('плохо'))).toBe('это *****')
  })

  it('should leave the text alone with no list', () => {
    expect(censorText('anything goes', new Set())).toBe('anything goes')
  })
})
