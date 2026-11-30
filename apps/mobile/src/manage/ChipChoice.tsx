import { StyleSheet, Text, View } from 'react-native'

import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'

type Option = { id: string; name: string }

type Props = {
  testID: string
  label: string
  options: Option[]
  // One picked for a single choice, any number for several
  selectedIds: string[]
  isMultiple?: boolean
  empty?: string
  onChange: (selectedIds: string[]) => void
}

/** A form's choice as chips that wrap: one of a few, such as a role, or several, such as rooms or labels. */
const ChipChoice = ({ testID, label, options, selectedIds, isMultiple = false, empty, onChange }: Props) => {
  const theme = useTheme()

  return (
    <View style={styles.field} accessibilityRole={isMultiple ? undefined : 'radiogroup'} accessibilityLabel={label}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <View style={styles.chips}>
        {options.map((option) => {
          const isSelected = selectedIds.includes(option.id)
          return (
            <Chip
              key={option.id}
              testID={`${testID}-${option.name}`}
              label={option.name}
              isSelected={isSelected}
              onPress={() => {
                if (!isMultiple) onChange([option.id])
                else onChange(isSelected ? selectedIds.filter((id) => id !== option.id) : [...selectedIds, option.id])
              }}
            />
          )
        })}
        {options.length === 0 && empty && <Text style={{ color: theme.textMuted }}>{empty}</Text>}
      </View>
    </View>
  )
}

export default ChipChoice

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: 14, fontWeight: '500' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
