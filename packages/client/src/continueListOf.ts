// A list item's line: its indent, then "- " or a number and ". ", then what it says
const LIST_ITEM = /^(\s*)(?:(-)|(\d{1,3})\.) (.*)$/

/**
 * What the composer holds after a new line is started at `at` in a list: the next item's marker, "- " or the next
 * number, or, after an empty item, the list ended with that item's marker taken away. Null when the change isn't one
 * new line at `at` after a list item, so typing and pasting stay as they are. `at` is needed, as a new line before or
 * after another gives the same text.
 *
 * @example
 * continueListOf('- Eggs', '- Eggs\n', 6) // { text: '- Eggs\n- ', cursor: 9 }
 * continueListOf('- Eggs\n- ', '- Eggs\n- \n', 9) // { text: '- Eggs\n', cursor: 7 }
 */
const continueListOf = (previous: string, next: string, at: number): { text: string; cursor: number } | null => {
  if (next !== `${previous.slice(0, at)}\n${previous.slice(at)}`) return null

  const lineStart = previous.lastIndexOf('\n', at - 1) + 1
  const item = LIST_ITEM.exec(previous.slice(lineStart, at))
  if (!item) return null
  const [, indent = '', dash, number, said = ''] = item

  if (!said.trim()) {
    // A new line before an item's words leaves its marker where it is
    const lineEnd = previous.indexOf('\n', at)
    if (previous.slice(at, lineEnd === -1 ? undefined : lineEnd).trim()) return null
    return { text: previous.slice(0, lineStart) + previous.slice(at), cursor: lineStart }
  }
  const marker = `${indent}${dash ? '- ' : `${String(Number(number) + 1)}. `}`
  return { text: `${next.slice(0, at + 1)}${marker}${next.slice(at + 1)}`, cursor: at + 1 + marker.length }
}

export default continueListOf
