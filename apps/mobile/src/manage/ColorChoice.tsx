import { Pressable, StyleSheet, Text, View } from 'react-native'

import { LABEL_COLORS } from '@jalwa/client/labelSettings'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = { value: string | null; onChange: (color: string) => void }

/** A label's colour, as dots to pick from, with one set elsewhere among them if it's none of these. */
const ColorChoice = ({ value, onChange }: Props) => {
  const theme = useTheme()
  const colors =
    value && !LABEL_COLORS.some((color) => color.value === value)
      ? [...LABEL_COLORS, { name: 'Its own colour', value }]
      : LABEL_COLORS

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textMuted }]}>Colour</Text>
      <View style={styles.colors}>
        {colors.map((color) => (
          <Pressable
            key={color.value}
            testID={`label-color-${color.name}`}
            accessibilityRole='button'
            accessibilityLabel={color.name}
            accessibilityState={{ selected: color.value === value }}
            hitSlop={3}
            style={[styles.color, { backgroundColor: color.value }]}
            onPress={() => {
              onChange(color.value)
            }}
          >
            {color.value === value && <Icon name='checkmark' size={18} color='#ffffff' />}
          </Pressable>
        ))}
      </View>
    </View>
  )
}

export default ColorChoice

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: 14, fontWeight: '500' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  // All eight fit across a narrow phone
  color: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})
