import { MATCH_END, MATCH_START } from '@jalwa/client/messageSearch'
import { StyleSheet, Text } from 'react-native'

const MARKS = new RegExp(`${MATCH_START}|${MATCH_END}`)

// A text without the marks around its matches, for screen readers
export const plainOf = (text: string) => text.split(MARKS).join('')

// The words a search matched, in bold
const MarkedText = ({ text }: { text: string }) =>
  text.split(MARKS).map((piece, index) => (
    // Pieces alternate between around a match and the match itself
    <Text key={index} style={index % 2 === 1 ? styles.match : undefined}>
      {piece}
    </Text>
  ))

export default MarkedText

const styles = StyleSheet.create({ match: { fontWeight: '800' } })
