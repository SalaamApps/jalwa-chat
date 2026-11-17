const EMOJI_PATTERN = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]️?⃣)/u

/**
 * Whether the text is exactly one emoji, including ones made of several code points such as flags, skin tones and
 * families. A reaction must be one.
 */
const isSingleEmoji = (text: string): boolean => {
  const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)]
  return graphemes.length === 1 && EMOJI_PATTERN.test(text)
}

export default isSingleEmoji
