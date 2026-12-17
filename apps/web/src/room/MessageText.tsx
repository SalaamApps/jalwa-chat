import { formattedPiecesOf } from '@jalwa/shared/formatting'
import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { cn } from 'cn'

import PhoneLink from './PhoneLink.tsx'

type Props = {
  className?: string
  content: string
  nameOf: (userId: string) => string
  // A clicked hashtag's tag, without its #; with none, tags show as plain text
  onHashtag?: (tag: string) => void
}

const TOKEN = /(<@[0-9a-f-]{36}>|<!all>|<!important>)/gi
const PERSON = /^<@([0-9a-f-]{36})>$/i

// shortcut: quote lines ("> ") show their marker as written, as on the phone; style them once asked
/**
 * A message's text, formatted WhatsApp style by the shared rules (bold, italic, strike, code, links, phone numbers, hashtags and list bullets), with
 * mention tokens shown as names, as the phone's MessageText does. A hashtag searches for it when clicked.
 */
const MessageText = ({ className, content, nameOf, onHashtag }: Props) => (
  <p className={cn('break-words whitespace-pre-wrap', className)}>
    {formattedPiecesOf(content).map((piece, pieceIndex) => {
      const style = cn(
        piece.bold && 'font-semibold',
        piece.italic && 'italic',
        piece.strike && 'line-through',
        piece.code && 'rounded bg-current/10 px-1 font-mono text-[0.9em]',
      )
      const { hashtag } = piece
      if (hashtag && onHashtag) {
        return (
          <button
            key={pieceIndex}
            type='button'
            className={cn(style, 'underline underline-offset-2')}
            onClick={() => {
              onHashtag(hashtag)
            }}
          >
            {piece.text}
          </button>
        )
      }
      if (piece.phone) {
        return (
          <PhoneLink
            key={pieceIndex}
            className={cn(style, 'underline underline-offset-2')}
            text={piece.text}
            phone={piece.phone}
          />
        )
      }
      if (piece.link) {
        return (
          <a
            key={pieceIndex}
            className={cn(style, 'underline underline-offset-2')}
            href={piece.text}
            target='_blank'
            rel='noopener noreferrer'
          >
            {piece.text}
          </a>
        )
      }
      return (
        <span key={pieceIndex} className={style}>
          {(piece.code ? [piece.text] : piece.text.split(TOKEN)).map((part, partIndex) => {
            const personId = PERSON.exec(part)?.[1]
            let mention: string | null = null
            if (part === MENTION_ALL) mention = '@all'
            else if (part === MENTION_IMPORTANT) mention = '@important'
            else if (personId) mention = `@${nameOf(personId.toLowerCase())}`
            return mention ? (
              <span key={partIndex} className='font-semibold text-(--mention)'>
                {mention}
              </span>
            ) : (
              part
            )
          })}
        </span>
      )
    })}
  </p>
)

export default MessageText
