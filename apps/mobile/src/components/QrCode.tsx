import { qrModulesOf } from '@jalwa/shared/signInSlips'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

type Props = { value: string; size: number; accessibilityLabel: string }

// Squares of quiet white around the code, which scanners need to find it
const QUIET_MODULES = 4

/**
 * A QR code drawn as rows of views, black on white whatever the theme, as scanners read dark on light. Its squares are
 * whole pixels wide, rounded down, so it stays sharp; the white border takes what is left.
 */
const QrCode = ({ value, size, accessibilityLabel }: Props) => {
  const modules = useMemo(() => qrModulesOf(value), [value])
  const moduleSize = Math.floor(size / (modules.length + QUIET_MODULES * 2))

  return (
    <View
      accessible
      accessibilityRole='image'
      accessibilityLabel={accessibilityLabel}
      style={[styles.quiet, { width: size, height: size }]}
    >
      {modules.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((isDark, columnIndex) => (
            <View
              key={columnIndex}
              style={{ width: moduleSize, height: moduleSize, backgroundColor: isDark ? '#000' : '#fff' }}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

export default QrCode

const styles = StyleSheet.create({
  quiet: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  row: { flexDirection: 'row' },
})
