// Formatting is written into a message's text, WhatsApp style, so every device shows the same message. See
// docs/architecture/messages.md#formatting.

// A marker counts only around text that starts and ends with something other than a space, with no letter or digit
// just outside it, so snake_case and 2*3*4 stay as they are. Links and code are matched first, so their insides stay.
const FORMATTED = new RegExp(
  [
    /https?:\/\/\S+/,
    /```[\s\S]+?```/,
    /`[^`\n]+`/,
    /(?<![\p{L}\p{N}*])\*(?=\S).+?(?<=\S)\*(?![\p{L}\p{N}*])/u,
    /(?<![\p{L}\p{N}_])_(?=\S).+?(?<=\S)_(?![\p{L}\p{N}_])/u,
    /(?<![\p{L}\p{N}~])~(?=\S).+?(?<=\S)~(?![\p{L}\p{N}~])/u,
  ]
    .map((pattern) => pattern.source)
    .join('|'),
  'gu',
)
const QUOTE = /^> ?/gm

const unwrap = (match: string): string => {
  if (match.startsWith('http')) return match
  if (match.startsWith('```')) return match.slice(3, -3).replace(/^\s*\n|\n\s*$/g, '')
  if (match.startsWith('`')) return match.slice(1, -1)
  // Markers can sit inside one another, as in *_both_*
  return stripFormatting(match.slice(1, -1))
}

/**
 * The text without its formatting markers, for places that show plain text, such as a push. List dashes stay.
 */
export const stripFormatting = (text: string): string => text.replace(FORMATTED, unwrap).replace(QUOTE, '')
