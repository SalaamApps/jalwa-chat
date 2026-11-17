import normaliseWord from './normaliseWord.ts'

// A word is a run of letters, numbers and apostrophes, so `don't` is one word and `bad!` matches `bad`
const WORD_PATTERN = /[\p{L}\p{N}\p{M}'’]+/gu

/**
 * Replaces every blocked word in the text with asterisks of the same length. Matches whole words, ignoring case and
 * accents. `blockedWords` must already be normalised with normaliseWord.
 *
 * @example
 * censorText('That is BAD news', new Set(['bad'])) // 'That is *** news'
 */
const censorText = (text: string, blockedWords: ReadonlySet<string>): string => {
  if (blockedWords.size === 0) return text
  return text.replace(WORD_PATTERN, (word) => (blockedWords.has(normaliseWord(word)) ? '*'.repeat(word.length) : word))
}

export default censorText
