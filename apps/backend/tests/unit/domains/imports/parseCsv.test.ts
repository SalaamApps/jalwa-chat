import { describe, expect, it } from 'vitest'

import parseCsv, { writeCsv } from '../../../../src/domains/imports/parseCsv.ts'

describe('parseCsv', () => {
  it('should read quoted fields with commas, quotes and line breaks, and skip blank lines', () => {
    const text = '﻿name,email\r\n"Smith, Jane","jane@example.com"\n\n"He said ""hi""\nthere",x\n'

    expect(parseCsv(text)).toEqual([
      ['name', 'email'],
      ['Smith, Jane', 'jane@example.com'],
      ['He said "hi"\nthere', 'x'],
    ])
  })

  it('should keep empty fields and a last line with no line end', () => {
    expect(parseCsv('a,,c\nd,e,')).toEqual([
      ['a', '', 'c'],
      ['d', 'e', ''],
    ])
  })
})

describe('writeCsv', () => {
  it('should quote where needed, stop formulas, and read back the same', () => {
    const rows = [
      ['Smith, Jane', 'He said "hi"', 'plain'],
      ['=SUM(A1)', '@home', 'x'],
    ]

    const text = writeCsv(rows)

    expect(text).toBe('"Smith, Jane","He said ""hi""",plain\r\n\'=SUM(A1),\'@home,x')
    expect(parseCsv(writeCsv([rows[0] ?? []]))).toEqual([rows[0]])
  })
})
