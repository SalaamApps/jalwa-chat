import { describe, expect, it } from 'vitest'

import { toEditableText, toMessageContent } from '../src/mentionText.ts'

const SAM = '0193f0a2-1111-7000-8000-000000000001'
const SAM_LEE = '0193f0a2-2222-7000-8000-000000000002'
const people = [
  { user_id: SAM, name: 'Sam' },
  { user_id: SAM_LEE, name: 'Sam Lee' },
]

describe('toMessageContent', () => {
  it('should turn a member name into their token, preferring the longest name', () => {
    expect(toMessageContent('Hi @Sam Lee and @Sam', people)).toBe(`Hi <@${SAM_LEE}> and <@${SAM}>`)
  })

  it('should turn @all and @important into their tokens', () => {
    expect(toMessageContent('@all please, @important', [])).toBe('<!all> please, <!important>')
  })

  it('should leave a name that runs into other letters alone', () => {
    expect(toMessageContent('@Samantha', people)).toBe('@Samantha')
  })
})

describe('toEditableText', () => {
  it('should turn tokens back into what was typed', () => {
    const names = new Map([[SAM, 'Sam']])
    expect(
      toEditableText(
        `<!all> <!important> ask <@${SAM.toUpperCase()}> <@${'-'.repeat(36)}>`,
        (id) => names.get(id) ?? 'Someone',
      ),
    ).toBe(`@all @important ask @Sam <@${'-'.repeat(36)}>`)
  })
})

describe('toMessageContent in an email address', () => {
  it('should mention nobody for an @ inside a word', () => {
    expect(toMessageContent('Write to bob@all.com or ann@Sam.org', [{ user_id: 'sam', name: 'Sam' }])).toBe(
      'Write to bob@all.com or ann@Sam.org',
    )
  })
})
