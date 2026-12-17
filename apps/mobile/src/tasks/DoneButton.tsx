import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icon from '../components/Icon.tsx'

type Props = {
  testID: string
  // Whose task it is, before the label, when it isn't the reader's own
  who?: string
  isDone: boolean
  textColor: string
  mutedColor: string
  accent: string
  fillTextColor: string
  onPress: () => void
}

/**
 * A plain task's tick: grey with an outlined tick and "Mark as done" until it's pressed, then filled with a tick and
 * "Done", saying a second press undoes it.
 */
const DoneButton = ({ testID, who, isDone, textColor, mutedColor, accent, fillTextColor, onPress }: Props) => (
  <Pressable
    testID={testID}
    accessibilityRole='checkbox'
    accessibilityState={{ checked: isDone }}
    accessibilityLabel={`${who ? `${who}: ` : ''}Mark as done`}
    accessibilityHint={isDone ? 'Tap again to undo' : undefined}
    style={[styles.button, isDone ? { backgroundColor: accent, borderColor: accent } : { borderColor: mutedColor }]}
    onPress={onPress}
  >
    <Icon
      name={isDone ? 'checkmark-circle' : 'checkmark-circle-outline'}
      size={20}
      color={isDone ? fillTextColor : mutedColor}
    />
    <View>
      <Text style={[styles.label, { color: isDone ? fillTextColor : textColor }]}>
        {isDone ? 'Done' : 'Mark as done'}
      </Text>
      {isDone && <Text style={[styles.hint, { color: fillTextColor }]}>Tap again to undo</Text>}
    </View>
  </Pressable>
)

export default DoneButton

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  label: { fontWeight: '600' },
  hint: { fontSize: 11, opacity: 0.85 },
})
