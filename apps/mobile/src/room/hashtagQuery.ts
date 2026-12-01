/**
 * The tag being typed after a # just before the cursor, such as "volc" in "See #volc", or null when there is none. A #
 * inside a word, as in C#, starts none. Keep the letters in step with the hashtag rule in @jalwa/shared/formatting.
 */
export const hashtagQueryOf = (text: string, cursor: number) => {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)#([\p{L}\p{N}_-]{0,50})$/u.exec(before)
  return match ? (match[1] ?? '') : null
}

/**
 * The text with the tag being typed, letters after the cursor too, replaced by "#tag", and where the cursor goes after
 * it. A space follows, unless a space or punctuation already does.
 */
export const insertHashtag = (text: string, cursor: number, tag: string) => {
  const query = hashtagQueryOf(text, cursor) ?? ''
  const start = cursor - query.length - 1
  const after = text.slice(cursor).replace(/^[\p{L}\p{N}_-]*/u, '')
  const inserted = /^[\s\p{P}]/u.test(after) ? `#${tag}` : `#${tag} `
  return { text: `${text.slice(0, start)}${inserted}${after}`, cursor: start + inserted.length }
}
