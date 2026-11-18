import { describe, expect, it } from 'vitest'

import parseCsv, { writeCsv } from '../../../../src/domains/imports/parseCsv.ts'

describe('parseCsv', () => {
  it('should read quoted fields with commas, quotes and line breaks, and skip blank lines', () => {
    const text = '﻿name,email\r\n"Smith, Jane","jane@example.com"\n\n"He said ""hi""\nthere",x\n'

    expect(parseCsv(text)).toEqual([
      { line: 1, fields: ['name', 'email'] },
      { line: 2, fields: ['Smith, Jane', 'jane@example.com'] },
      { line: 4, fields: ['He said "hi"\nthere', 'x'] },
    ])
  })

  it('should keep empty fields and a last line with no line end', () => {
    expect(parseCsv('a,,c\nd,e,')).toEqual([
      { line: 1, fields: ['a', '', 'c'] },
      { line: 2, fields: ['d', 'e', ''] },
    ])
  })

  it('should give each row the line it starts on, after blank lines and fields over several lines', () => {
    const text = 'name\r\n\r\n"Two\r\nlines"\n\nlast'

    expect(parseCsv(text).map((row) => row.line)).toEqual([1, 3, 6])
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
    expect(parseCsv(writeCsv([rows[0] ?? []]))).toEqual([{ line: 1, fields: rows[0] }])
  })
})
