/**
 * The tag being typed after a # just before the cursor, such as "volc" in "See #volc", or null when there is none. A #
 * inside a word, as in C#, starts none. Keep the letters in step with the hashtag rule in @jalwa/shared/formatting.
 */
export const hashtagQueryOf = (text: string, cursor: number) => {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)#([\p{L}\p{N}_-]{0,50})$/u.exec(before)
  return match ? (match[1] ?? '') : null
}

/** The text with the tag being typed replaced by "#tag ", and where the cursor goes after it. */
export const insertHashtag = (text: string, cursor: number, tag: string) => {
  const query = hashtagQueryOf(text, cursor) ?? ''
  const start = cursor - query.length - 1
  const inserted = `#${tag} `
  return { text: `${text.slice(0, start)}${inserted}${text.slice(cursor)}`, cursor: start + inserted.length }
}
