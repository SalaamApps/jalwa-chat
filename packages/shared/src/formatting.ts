// Formatting is written into a message's text, WhatsApp style, so every device shows the same message. See
// docs/architecture/messages.md#formatting.

// A marker counts only around text that starts and ends with something other than a space, with no letter or digit
// just outside it, so snake_case and 2*3*4 stay as they are
const BOLD = /(?<![\p{L}\p{N}*])\*(?=\S)(.+?)(?<=\S)\*(?![\p{L}\p{N}*])/gu
const ITALIC = /(?<![\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu
const STRIKE = /(?<![\p{L}\p{N}~])~(?=\S)(.+?)(?<=\S)~(?![\p{L}\p{N}~])/gu
const CODE_BLOCK = /```\n?([\s\S]+?)\n?```/g
const CODE = /`([^`\n]+)`/g
const QUOTE = /^> ?/gm

/**
 * The text without its formatting markers, for places that show plain text, such as a push.
 */
export const stripFormatting = (text: string) =>
  text
    .replace(CODE_BLOCK, '$1')
    .replace(CODE, '$1')
    .replace(BOLD, '$1')
    .replace(ITALIC, '$1')
    .replace(STRIKE, '$1')
    .replace(QUOTE, '')
