import { describe, expect, it } from 'vitest'

import filterByKeywords from '../src/components/filterByKeywords.ts'
import toLocalInput from '../src/data/toLocalInput.ts'
import namesOf from '../src/manage/namesOf.ts'
import { toneOf } from '../src/personal/ListRow.tsx'
import emojiOf from '../src/settings/emojiOf.ts'
import hourChoicesOf from '../src/settings/hourChoicesOf.ts'
import handleOf from '../src/shell/handleOf.ts'

describe('namesOf', () => {
  it('should list up to three names in full', () => {
    expect(namesOf(['Sam'])).toBe('Sam')
    expect(namesOf(['Sam', 'Ali', 'Mo'])).toBe('Sam, Ali and Mo')
  })

  it('should count the rest past three', () => {
    expect(namesOf(['Sam', 'Ali', 'Mo', 'Zara'])).toBe('Sam, Ali and 2 others')
    expect(namesOf(Array.from({ length: 1202 }, (_, index) => `P${index}`))).toBe('P0, P1 and 1,200 others')
  })
})

describe('toLocalInput', () => {
  it('should give the time on the clock in London, either side of its change', () => {
    expect(toLocalInput('2026-01-15T09:30:00Z')).toBe('2026-01-15T09:30')
    expect(toLocalInput('2026-07-15T09:30:00Z')).toBe('2026-07-15T10:30')
  })

  it('should take Postgres’s space between date and time, and nothing as empty', () => {
    expect(toLocalInput('2026-07-15 09:30:00Z')).toBe('2026-07-15T10:30')
    expect(toLocalInput(null)).toBe('')
  })
})

describe('filterByKeywords', () => {
  const id = '01a27359-6057-7b1c-97d8-07d1e40803b0'

  it('should match a room by its name, not its id', () => {
    expect(filterByKeywords(id, 'bio', ['Biology'])).toBeGreaterThan(0)
    expect(filterByKeywords(id, '-', ['Biology'])).toBe(0)
    expect(filterByKeywords(id, '7b1c', ['Biology'])).toBe(0)
  })

  it('should fall back to the value when an item has no keywords', () => {
    expect(filterByKeywords('Search everything', 'search')).toBeGreaterThan(0)
  })
})

describe('toneOf', () => {
  const now = new Date('2026-12-14T09:00:00Z')

  it('should be quiet when nothing waits on it, late once its time has passed, and due before', () => {
    expect(toneOf(false, new Date('2026-12-13T09:00:00Z'), now)).toBe('quiet')
    expect(toneOf(true, new Date('2026-12-14T09:00:00Z'), now)).toBe('late')
    expect(toneOf(true, new Date('2026-12-15T09:00:00Z'), now)).toBe('due')
    expect(toneOf(true, null, now)).toBe('due')
  })
})

describe('emojiOf', () => {
  it('should take the first emoji, skin tone and joins included', () => {
    expect(emojiOf('👍🏽 thanks')).toBe('👍🏽')
    expect(emojiOf('  👨‍👩‍👧 family')).toBe('👨‍👩‍👧')
    expect(emojiOf('❤️')).toBe('❤️')
  })

  it('should be null when the text starts with something else', () => {
    expect(emojiOf('thanks 👍')).toBeNull()
    expect(emojiOf('')).toBeNull()
  })
})

describe('hourChoicesOf', () => {
  it('should offer each hour of the day', () => {
    const choices = hourChoicesOf(null)
    expect(choices).toHaveLength(24)
    expect(choices.at(0)).toEqual({ value: '00:00', label: '00:00' })
    expect(choices.at(-1)).toEqual({ value: '23:00', label: '23:00' })
  })

  it('should keep a time set on the phone that isn’t on the hour, in its place', () => {
    const values = hourChoicesOf('22:30').map((choice) => choice.value)
    expect(values).toHaveLength(25)
    expect(values.slice(22)).toEqual(['22:00', '22:30', '23:00'])
    expect(hourChoicesOf('22:00')).toHaveLength(24)
  })
})

describe('handleOf', () => {
  it('should make a handle from an organisation’s name', () => {
    expect(handleOf('St Mary’s School')).toBe('st-marys-school')
    expect(handleOf("  King's College (Year 7) ")).toBe('kings-college-year-7')
  })

  it('should keep to 40 characters', () => {
    expect(handleOf('a'.repeat(50))).toHaveLength(40)
  })
})
