import { MATCH_END, MATCH_START } from '@jalwa/client/messageSearch'

const ACCENT = /[̀-ͯ]/
// Printable ASCII and spaces
const PLAIN = /^[\s\x20-\x7e]*$/

// Case and accents fold away, as in the message index, and curly apostrophes straighten. The text keeps its length, so
// a place in one is the same place in the other
const foldText = (text: string) => {
  // Most names, and quick, as every name is folded with each letter typed
  if (PLAIN.test(text)) return text.toLowerCase()
  return text
    .split('')
    .map((letter) => {
      if (letter === '’') return "'"
      const [base, mark] = letter.normalize('NFD')
      return (base && mark && ACCENT.test(mark) ? base : letter).toLowerCase().charAt(0)
    })
    .join('')
}

export const wordsIn = (search: string) => foldText(search).split(/\s+/).filter(Boolean)

/** Whether a name, such as a room's, has every word, anywhere in it. */
export const hasEveryWord = (name: string, words: string[]) => {
  const folded = foldText(name)
  return words.every((word) => folded.includes(word))
}

/** Whether a word of the text starts with what is typed, so "rip" isn't offered a room named "Year 8 trip". */
export const hasWordStartingWith = (text: string, typed: string) => {
  const folded = foldText(text)
  const start = foldText(typed)
  let at = folded.indexOf(start)
  while (at > 0 && /[\p{L}\p{N}]/u.test(folded.charAt(at - 1))) at = folded.indexOf(start, at + 1)
  return at >= 0
}

/**
 * A text with the same marks around each word it has as a message's snippet comes with, for MarkedText.
 *
 * @example
 * markWords('Football club', ['club']) // 'Football \u0002club\u0003'
 */
export const markWords = (text: string, words: string[]) => {
  const folded = foldText(text)
  const isMarked = Array.from({ length: text.length }, () => false)
  for (const word of words) {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
      isMarked.fill(true, at, at + word.length)
    }
  }
  let marked = ''
  for (const [index, letter] of text.split('').entries()) {
    if (isMarked[index] && !isMarked[index - 1]) marked += MATCH_START
    marked += letter
    if (isMarked[index] && !isMarked[index + 1]) marked += MATCH_END
  }
  return marked
}
