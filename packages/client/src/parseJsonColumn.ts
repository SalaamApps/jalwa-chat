// Reads an array SQLite holds as JSON text, as the sync streams send arrays and JSON
const parseJsonColumn = <Value>(text: string | null, fallback: Value): Value => {
  if (!text) return fallback
  try {
    return JSON.parse(text) as Value
  } catch {
    return fallback
  }
}

export default parseJsonColumn
