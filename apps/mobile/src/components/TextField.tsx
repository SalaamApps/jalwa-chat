import type { ComponentRef, Ref } from 'react'
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

type Props = Omit<TextInputProps, 'style'> & {
  // For moving to this field from the one before, with Next on the keyboard
  ref?: Ref<ComponentRef<typeof TextInput>>
  label: string
  hint?: string
}

// A labelled text field. The label is the field's accessibility label too
const TextField = ({ ref, label, hint, ...inputProps }: Props) => {
  const theme = useTheme()

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={theme.textMuted}
        selectionColor={theme.accent}
        style={[styles.input, { color: theme.text, backgroundColor: theme.surface }]}
        {...inputProps}
      />
      {hint && <Text style={[styles.hint, { color: theme.textMuted }]}>{hint}</Text>}
    </View>
  )
}

export default TextField

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '500' },
  input: { minHeight: 50, borderRadius: 12, paddingHorizontal: 14, fontSize: 17 },
  hint: { fontSize: 13 },
})
