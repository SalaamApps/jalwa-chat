// Formatting is written into a message's text, WhatsApp style, so every device shows the same message. See
// docs/architecture/messages.md#formatting.

// A marker counts only around text that starts and ends with something other than a space, with no letter or digit
// just outside it, so snake_case and 2*3*4 stay as they are. Links and code are matched first, so their insides stay.
// A hashtag is # then letters, digits, underscores and hyphens between them, with at least one letter, not straight
// after a letter, digit, & or /, so #volcano and #year-7 count but #1, C# and the # in a link or &#39; don't.
const FORMATTED = new RegExp(
  [
    /https?:\/\/\S+/,
    /```[\s\S]+?```/,
    /`[^`\n]+`/,
    /(?<![\p{L}\p{N}_&#/])#(?=(?:[\p{N}_]|-(?=[\p{L}\p{N}_]))*\p{L})[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/u,
    /(?<![\p{L}\p{N}*])\*(?=\S).+?(?<=\S)\*(?![\p{L}\p{N}*])/u,
    /(?<![\p{L}\p{N}_])_(?=\S).+?(?<=\S)_(?![\p{L}\p{N}_])/u,
    /(?<![\p{L}\p{N}~])~(?=\S).+?(?<=\S)~(?![\p{L}\p{N}~])/u,
  ]
    .map((pattern) => pattern.source)
    .join('|'),
  'gu',
)
const QUOTE = /^> ?/gm
// A list item's dash, at a line's start after any indent
const LIST_DASH = /(^|\n)([ \t]*)- /g

// Markers can sit inside one another, as in *_~all~_*. Only three levels are followed, which is all the three kinds
// need, so a message of thousands of markers cannot run out of stack.
const NESTING_MAX = 3

const strip = (text: string, depth: number): string =>
  text.replace(FORMATTED, (match) => {
    if (match.startsWith('http') || match.startsWith('#')) return match
    if (match.startsWith('```')) return match.slice(3, -3).replace(/^\s*\n|\n\s*$/g, '')
    if (match.startsWith('`')) return match.slice(1, -1)
    const inside = match.slice(1, -1)
    return depth < NESTING_MAX ? strip(inside, depth + 1) : inside
  })

/**
 * The text without its formatting markers, for places that show plain text, such as a push. List dashes stay.
 */
export const stripFormatting = (text: string) => strip(text, 1).replace(QUOTE, '')

export type FormattedPiece = {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  // Inline code, or a block of code between lines of three backticks
  code?: 'inline' | 'block'
  link?: boolean
  // A hashtag's tag, without its #, as in #volcano
  hashtag?: string
}

type Style = Omit<FormattedPiece, 'text'>

const piecesOf = (text: string, style: Style, depth: number): FormattedPiece[] => {
  const pieces: FormattedPiece[] = []
  let last = 0
  for (const match of text.matchAll(FORMATTED)) {
    const [found] = match
    if (match.index > last) pieces.push({ ...style, text: text.slice(last, match.index) })
    last = match.index + found.length

    if (found.startsWith('http')) pieces.push({ ...style, text: found, link: true })
    else if (found.startsWith('#')) pieces.push({ ...style, text: found, hashtag: found.slice(1) })
    else if (found.startsWith('```')) {
      pieces.push({ ...style, text: found.slice(3, -3).replace(/^\s*\n|\n\s*$/g, ''), code: 'block' })
    } else if (found.startsWith('`')) pieces.push({ ...style, text: found.slice(1, -1), code: 'inline' })
    else {
      const marker = { '*': 'bold', _: 'italic', '~': 'strike' }[found[0] ?? ''] as 'bold' | 'italic' | 'strike'
      const inside = found.slice(1, -1)
      const inner = { ...style, [marker]: true }
      pieces.push(...(depth < NESTING_MAX ? piecesOf(inside, inner, depth + 1) : [{ ...inner, text: inside }]))
    }
  }
  if (last < text.length) pieces.push({ ...style, text: text.slice(last) })
  return pieces
}

/**
 * A message's text as pieces to draw, each with its formatting, by the same rules stripFormatting follows. A list
 * item's "- " shows as a bullet; quote markers and numbers stay in the text.
 *
 * @example
 * formattedPiecesOf('*Trip* on') // [{ text: 'Trip', bold: true }, { text: ' on' }]
 * formattedPiecesOf('- Eggs') // [{ text: '• Eggs' }]
 */
export const formattedPiecesOf = (text: string): FormattedPiece[] => {
  // Whether the piece starts a line, as a piece can start part way along one
  let isLineStart = true
  return piecesOf(text, {}, 1).map((piece) => {
    const shown = piece.code
      ? piece.text
      : piece.text.replace(LIST_DASH, (dash, before: string, indent: string, offset: number) =>
          offset === 0 && !before && !isLineStart ? dash : `${before}${indent}• `,
        )
    isLineStart = piece.text.endsWith('\n')
    return shown === piece.text ? piece : { ...piece, text: shown }
  })
}

/** The tags in a message, without their #, in the order written, such as ['volcano'] for "See #volcano". */
export const hashtagsOf = (text: string) =>
  formattedPiecesOf(text).flatMap((piece) => (piece.hashtag ? [piece.hashtag] : []))
