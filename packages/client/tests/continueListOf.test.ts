import { describe, expect, it } from 'vitest'

import continueListOf from '../src/continueListOf.ts'

describe('continueListOf', () => {
  it('should start the next item of a dashed list', () => {
    expect(continueListOf('Shopping\n- Eggs', 'Shopping\n- Eggs\n', 15)).toEqual({
      text: 'Shopping\n- Eggs\n- ',
      cursor: 18,
    })
  })

  it('should number the next item, keeping the indent', () => {
    expect(continueListOf('  9. Nine', '  9. Nine\n', 9)).toEqual({ text: '  9. Nine\n  10. ', cursor: 16 })
  })

  it('should end the list on an empty item, taking its marker away', () => {
    expect(continueListOf('1. One\n2. ', '1. One\n2. \n', 10)).toEqual({ text: '1. One\n', cursor: 7 })
  })

  it('should continue from a new line in the middle, leaving what follows', () => {
    expect(continueListOf('- A\nafter', '- A\n\nafter', 3)).toEqual({ text: '- A\n- \nafter', cursor: 6 })
  })

  it("should leave a new line between an item's marker and its words", () => {
    expect(continueListOf('- Eggs', '- \nEggs', 2)).toBeNull()
  })

  it('should leave a new line on the empty line after a list, which gives the same text', () => {
    expect(continueListOf('- A\n', '- A\n\n', 4)).toBeNull()
  })

  it('should leave lines that are not list items, typing and pastes as they are', () => {
    expect(continueListOf('Hello', 'Hello\n', 5)).toBeNull()
    expect(continueListOf('-Eggs', '-Eggs\n', 5)).toBeNull()
    expect(continueListOf('2.5 kg', '2.5 kg\n', 6)).toBeNull()
    expect(continueListOf('- Eggs', '- Eggs!', 6)).toBeNull()
    expect(continueListOf('- Eggs', '- Eggs\n\n', 6)).toBeNull()
  })
})
