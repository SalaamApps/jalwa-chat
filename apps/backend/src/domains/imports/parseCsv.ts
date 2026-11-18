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
