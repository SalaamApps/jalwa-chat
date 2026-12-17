import { formattedPiecesOf } from '@jalwa/shared/formatting'
import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { Linking, Platform, StyleSheet, Text, type TextStyle } from 'react-native'

import type { PhoneNumber } from './PhoneSheet.tsx'

type Props = {
  content: string
  color: string
  mentionColor: string
  nameOf: (userId: string) => string
  // A tapped hashtag's tag, without its #; with none, tags show as plain text
  onHashtag?: (tag: string) => void
  // A tapped phone number, as written and as digits to dial; with none, a tap calls it
  onPhone?: (number: PhoneNumber) => void
  // Where no long-press opens a menu, as in a timeline it would start selecting text under the menu
  isSelectable?: boolean
}

const TOKEN = /(<@[0-9a-f-]{36}>|<!all>|<!important>)/gi
const PERSON = /^<@([0-9a-f-]{36})>$/i
const MONOSPACE = Platform.select({ ios: 'Menlo', default: 'monospace' })

// shortcut: quote lines ("> ") show their marker as written; style them once someone asks
/**
 * A message's text, formatted WhatsApp style by the shared rules (bold, italic, strike, code, links, phone numbers, hashtags and list bullets), with
 * mention tokens shown as names. A hashtag looks like a link and searches the room for it when tapped.
 */
const MessageText = ({ content, color, mentionColor, nameOf, onHashtag, onPhone, isSelectable = false }: Props) => (
  <Text selectable={isSelectable} style={[styles.text, { color }]}>
    {formattedPiecesOf(content).map((piece, pieceIndex) => {
      const style: TextStyle = {
        ...(piece.bold && styles.bold),
        ...(piece.italic && styles.italic),
        ...(piece.strike && styles.strike),
        ...(piece.code && styles.code),
        ...((piece.link || piece.phone || (piece.hashtag && onHashtag)) && {
          color: mentionColor,
          textDecorationLine: 'underline',
        }),
      }
      const { hashtag } = piece
      if (hashtag && onHashtag) {
        return (
          <Text
            key={pieceIndex}
            style={style}
            accessibilityRole='link'
            onPress={() => {
              onHashtag(hashtag)
            }}
          >
            {piece.text}
          </Text>
        )
      }
      const { phone } = piece
      if (phone) {
        return (
          <Text
            key={pieceIndex}
            style={style}
            accessibilityRole='link'
            onPress={() => {
              if (onPhone) {
                onPhone({ text: piece.text, phone })
                return
              }
              Linking.openURL(`tel:${phone}`).catch((error: unknown) => {
                console.warn('[ROOM] Could not call the number', error)
              })
            }}
          >
            {piece.text}
          </Text>
        )
      }
      if (piece.link) {
        return (
          <Text
            key={pieceIndex}
            style={style}
            accessibilityRole='link'
            onPress={() => {
              Linking.openURL(piece.text).catch((error: unknown) => {
                console.warn('[ROOM] Could not open the link', error)
              })
            }}
          >
            {piece.text}
          </Text>
        )
      }
      return (
        <Text key={pieceIndex} style={style}>
          {(piece.code ? [piece.text] : piece.text.split(TOKEN)).map((part, partIndex) => {
            const personId = PERSON.exec(part)?.[1]
            let mention: string | null = null
            if (part === MENTION_ALL) mention = '@all'
            else if (part === MENTION_IMPORTANT) mention = '@important'
            else if (personId) mention = `@${nameOf(personId.toLowerCase())}`
            return mention ? (
              <Text key={partIndex} style={[styles.mention, { color: mentionColor }]}>
                {mention}
              </Text>
            ) : (
              part
            )
          })}
        </Text>
      )
    })}
  </Text>
)

export default MessageText

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 21 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  code: { fontFamily: MONOSPACE, fontSize: 14 },
  mention: { fontWeight: '600' },
})
