import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icon from '../components/Icon.tsx'

type Props = {
  isMine: boolean
  isAcknowledged: boolean
  // Of the room's other members
  acknowledgedCount: number
  memberCount: number
  textColor: string
  mutedColor: string
  accent: string
  onAcknowledge: () => void
  onShowWho: () => void
}

/**
 * Under an @important message: an Acknowledge button for the people it's for, which stays as a tick once pressed, and
 * for its sender how many have acknowledged it, which opens who has and who hasn't.
 */
const AcknowledgeCard = ({
  isMine,
  isAcknowledged,
  acknowledgedCount,
  memberCount,
  textColor,
  mutedColor,
  accent,
  onAcknowledge,
  onShowWho,
}: Props) => {
  if (isMine) {
    return (
      <Pressable
        testID='acknowledged-count'
        accessibilityRole='button'
        accessibilityHint='Shows who has acknowledged it'
        style={styles.row}
        onPress={onShowWho}
      >
        <Icon name='checkmark-done' size={18} color={textColor} />
        <Text style={[styles.label, { color: textColor }]}>
          {acknowledgedCount} of {memberCount} acknowledged
        </Text>
      </Pressable>
    )
  }

  if (isAcknowledged) {
    return (
      <View style={styles.row}>
        <Icon name='checkmark-done' size={18} color={mutedColor} />
        <Text style={[styles.label, { color: mutedColor }]}>You acknowledged this</Text>
      </View>
    )
  }

  return (
    <Pressable
      testID='acknowledge'
      accessibilityRole='button'
      accessibilityHint='Lets the sender know you have seen it'
      style={[styles.button, { borderColor: accent }]}
      onPress={onAcknowledge}
    >
      <Icon name='checkmark-done' size={18} color={accent} />
      <Text style={[styles.label, { color: accent }]}>Acknowledge</Text>
    </Pressable>
  )
}

export default AcknowledgeCard

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  label: { fontWeight: '600' },
})
