/**
 * The name being typed after an @ just before the cursor, such as "sa" in "Hi @sa", or null when there is none. An @
 * inside a word, as in an email address, starts none.
 */
export const mentionQueryOf = (text: string, cursor: number) => {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)@([^\s@]{0,30})$/u.exec(before)
  return match ? (match[1] ?? '') : null
}

/** The text with the @ being typed replaced by "@Name ", and where the cursor goes after it. */
export const insertMention = (text: string, cursor: number, name: string) => {
  const query = mentionQueryOf(text, cursor) ?? ''
  const start = cursor - query.length - 1
  const inserted = `@${name} `
  return { text: `${text.slice(0, start)}${inserted}${text.slice(cursor)}`, cursor: start + inserted.length }
}
