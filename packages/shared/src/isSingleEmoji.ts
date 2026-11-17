const EMOJI_MAX_LENGTH = 32

// One emoji: a flag of two regional indicators, a keycap, or pictographs joined by zero-width joiners, each with an
// optional variation selector or skin tone, and an optional tag sequence for flags such as England's
const EMOJI_PATTERN =
  /^(?:\p{RI}\p{RI}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$/u

/**
 * Whether the text is exactly one emoji, including ones made of several code points such as flags, skin tones and
 * families. A reaction must be one.
 */
const isSingleEmoji = (text: string): boolean => {
  if (text.length === 0 || text.length > EMOJI_MAX_LENGTH) return false
  if (!EMOJI_PATTERN.test(text)) return false

  const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)]
  return graphemes.length === 1
}

export default isSingleEmoji
