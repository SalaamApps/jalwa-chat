import { describe, expect, it } from 'vitest'

import { blockedWordsOf, retentionOptionsOf } from '../src/manage/organisationSettings.ts'

describe('retentionOptionsOf', () => {
  it('should offer the usual choices, with the one set now among them in order', () => {
    expect(retentionOptionsOf(365).map((option) => option.label)).toEqual([
      '30 days',
      '90 days',
      '6 months',
      '1 year',
      '2 years',
      '5 years',
      '10 years',
    ])
    expect(retentionOptionsOf(400).slice(3, 6)).toEqual([
      { label: '1 year', value: '365' },
      { label: '400 days', value: '400' },
      { label: '2 years', value: '730' },
    ])
  })
})

describe('blockedWordsOf', () => {
  it('should split what was typed into single words', () => {
    expect(blockedWordsOf(' rude, silly\nnasty ')).toEqual(['rude', 'silly', 'nasty'])
    expect(blockedWordsOf(' , ')).toEqual([])
  })
})
