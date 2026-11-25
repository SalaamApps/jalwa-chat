import { StyleSheet, Text, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

export type ChipLabel = { id: string; name: string; color: string | null }

// Two labels show, each a colour dot and its name, then "+1" for the rest
const LabelChips = ({ labels, max = 2 }: { labels: ChipLabel[]; max?: number }) => {
  const theme = useTheme()
  if (labels.length === 0) return null

  const shown = labels.slice(0, max)
  const rest = labels.length - shown.length

  return (
    <View style={styles.row}>
      {shown.map((label) => (
        <View key={label.id} style={[styles.chip, { borderColor: theme.line }]}>
          <View style={[styles.dot, { backgroundColor: label.color ?? theme.textMuted }]} />
          <Text style={[styles.chipText, { color: theme.textMuted }]} numberOfLines={1}>
            {label.name}
          </Text>
        </View>
      ))}
      {rest > 0 && <Text style={[styles.chipText, { color: theme.textMuted }]}>+{rest}</Text>}
    </View>
  )
}

export default LabelChips

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 1,
  },
  chipText: { fontSize: 11, fontWeight: '500' },
})
