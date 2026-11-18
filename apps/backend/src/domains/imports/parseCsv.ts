/**
 * Reads CSV text into rows of fields, as spreadsheets write it: commas between fields, double quotes around a field
 * that holds commas, quotes or line breaks, and two double quotes for one inside. Accepts \r\n or \n line ends and a
 * byte order mark, and drops blank lines.
 */
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const input = text.startsWith('﻿') ? text.slice(1) : text

  const endRow = () => {
    row.push(field)
    if (row.length > 1 || row[0] !== '') rows.push(row)
    row = []
    field = ''
  }

  for (let index = 0; index < input.length; index++) {
    const char = input[index] ?? ''
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index++
      endRow()
    } else {
      field += char
    }
  }
  if (field !== '' || row.length > 0) endRow()

  return rows
}

/**
 * Writes rows of fields as CSV, quoting any field that needs it. A field that starts with =, +, - or @ gets a leading
 * apostrophe, so a spreadsheet does not run it as a formula.
 */
export const writeCsv = (rows: string[][]) =>
  rows
    .map((row) =>
      row
        .map((value) => {
          const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
          return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
        })
        .join(','),
    )
    .join('\r\n')

export default parseCsv
