// Rows in lists by a key, keeping their order
const groupBy = <Row, Key>(rows: readonly Row[], keyOf: (row: Row) => Key) => {
  const grouped = new Map<Key, Row[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const group = grouped.get(key)
    if (group) group.push(row)
    else grouped.set(key, [row])
  }
  return grouped
}

export default groupBy
