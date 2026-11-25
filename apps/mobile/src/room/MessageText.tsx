import { formattedPiecesOf } from '@jalwa/shared/formatting'
import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { Linking, Platform, StyleSheet, Text, type TextStyle } from 'react-native'

type Props = {
  content: string
  color: string
  mentionColor: string
  nameOf: (userId: string) => string
}

const TOKEN = /(<@[0-9a-f-]{36}>|<!all>|<!important>)/gi
const PERSON = /^<@([0-9a-f-]{36})>$/i
const MONOSPACE = Platform.select({ ios: 'Menlo', default: 'monospace' })

// shortcut: quote ("> ") and list ("- ") lines show their markers as written; style them once someone asks
/**
 * A message's text, formatted WhatsApp style by the shared rules (bold, italic, strike, code and links), with mention
 * tokens shown as names.
 */
const MessageText = ({ content, color, mentionColor, nameOf }: Props) => (
  <Text selectable style={[styles.text, { color }]}>
    {formattedPiecesOf(content).map((piece, pieceIndex) => {
      const style: TextStyle = {
        ...(piece.bold && styles.bold),
        ...(piece.italic && styles.italic),
        ...(piece.strike && styles.strike),
        ...(piece.code && styles.code),
        ...(piece.link && { color: mentionColor, textDecorationLine: 'underline' }),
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
