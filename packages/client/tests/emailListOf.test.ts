import { describe, expect, it } from 'vitest'

import emailListOf from '../src/emailListOf.ts'

describe('emailListOf', () => {
  it('should take one address typed on its own', () => {
    expect(emailListOf(' sara@example.com ')).toEqual({ emails: ['sara@example.com'], invalid: [] })
  })

  it('should pick addresses out of a list copied from an email app, each once', () => {
    const pasted = 'Sara Ahmed <sara@example.com>, "Umm Yusuf" <UMM@example.org>; Sara@example.com'

    expect(emailListOf(pasted)).toEqual({ emails: ['sara@example.com', 'UMM@example.org'], invalid: [] })
  })

  it('should take a column copied from a spreadsheet, and a sentence that ends with an address', () => {
    expect(emailListOf('a@x.com\nb@x.com\r\nc@x.com')).toEqual({
      emails: ['a@x.com', 'b@x.com', 'c@x.com'],
      invalid: [],
    })
    expect(emailListOf('Write to mailto:office@school.org.').emails).toEqual(['office@school.org'])
  })

  it('should set aside what looks like an address but cannot be one', () => {
    expect(emailListOf('sara@school, ali@school.org')).toEqual({ emails: ['ali@school.org'], invalid: ['sara@school'] })
  })

  it('should find nothing in text with no address', () => {
    expect(emailListOf('Sara Ahmed')).toEqual({ emails: [], invalid: [] })
  })

  it('should keep an apostrophe that belongs to an address, and drop quotes and punctuation around one', () => {
    expect(emailListOf("o'brien@school.org, 'ali@school.org'").emails).toEqual(["o'brien@school.org", 'ali@school.org'])
    expect(emailListOf('Is it sara@school.org? Or sara@school.org!').emails).toEqual(['sara@school.org'])
    expect(emailListOf('"sara@home" <sara@school.org>')).toEqual({
      emails: ['sara@school.org'],
      invalid: ['sara@home'],
    })
  })

  it('should set aside what the backend would refuse, such as two dots in a row', () => {
    expect(emailListOf('a@b..com x@y.c').invalid).toEqual(['a@b..com', 'x@y.c'])
  })
})
