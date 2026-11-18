// A row and the line of the file it starts on, counting from 1, so a problem can name the line a person sees
export type CsvRow = {
  line: number
  fields: string[]
}

/**
 * Reads CSV text into rows of fields, as spreadsheets write it: commas between fields, double quotes around a field
 * that holds commas, quotes or line breaks, and two double quotes for one inside. Accepts \r\n or \n line ends and a
 * byte order mark, and drops blank lines.
 */
const parseCsv = (text: string): CsvRow[] => {
  const rows: CsvRow[] = []
  let fields: string[] = []
  let field = ''
  let quoted = false
  let line = 1
  let rowLine = 1
  const input = text.startsWith('\uFEFF') ? text.slice(1) : text

  const endRow = () => {
    fields.push(field)
    if (fields.length > 1 || fields[0] !== '') rows.push({ line: rowLine, fields })
    fields = []
    field = ''
  }

  for (let index = 0; index < input.length; index++) {
    const char = input[index] ?? ''
    if (char === '\n' || (char === '\r' && input[index + 1] !== '\n')) line++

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
      fields.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') {
        index++
        line++
      }
      endRow()
      rowLine = line
    } else {
      field += char
    }
  }
  if (field !== '' || fields.length > 0) endRow()

  return rows
}

// A spreadsheet runs a cell starting with one of these as a formula, so writeCsv puts an apostrophe in front
const FORMULA_START = /^[=+\-@\t\r]/

/**
 * Writes rows of fields as CSV, quoting any field that needs it. A field that starts like a formula gets a leading
 * apostrophe, so a spreadsheet does not run it. readCsvField takes it off again.
 */
export const writeCsv = (rows: string[][]) =>
  rows
    .map((row) =>
      row
        .map((value) => {
          const safe = FORMULA_START.test(value) ? `'${value}` : value
          return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
        })
        .join(','),
    )
    .join('\r\n')

// A field as a person meant it: trimmed, without the apostrophe writeCsv put before what looks like a formula
export const readCsvField = (field: string) => {
  const value = field.trim()
  return value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1).trim() : value
}

export default parseCsv
