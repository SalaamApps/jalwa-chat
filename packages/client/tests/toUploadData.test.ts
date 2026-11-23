import { describe, expect, it } from 'vitest'

import toUploadData from '../src/toUploadData.ts'

describe('toUploadData', () => {
  it('should turn SQLite booleans and JSON text back into booleans and arrays', () => {
    expect(
      toUploadData('poll', { question: 'Lunch?', allows_multiple: 0, options: '[{"id":"a","text":"Yes"}]' }),
    ).toEqual({
      question: 'Lunch?',
      allows_multiple: false,
      options: [{ id: 'a', text: 'Yes' }],
    })
  })

  it('should keep a null array as null, so it clears the column', () => {
    expect(toUploadData('user_preference', { quick_reactions: null })).toEqual({ quick_reactions: null })
  })

  it('should leave columns of other tables as they are', () => {
    expect(toUploadData('message', { content: '1', pinned: 1 })).toEqual({ content: '1', pinned: 1 })
  })

  it('should pass a delete with no data through', () => {
    expect(toUploadData('message_reaction', undefined)).toBeUndefined()
  })
})
