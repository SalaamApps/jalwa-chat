import { Picker, Row, Spacer, Text } from '@expo/ui'

export type NativePickerRowProps = {
  label: string
  value: string
  options: { label: string; value: string }[]
  onChange: (value: string) => void
}

export type NativePickerMenuProps = Omit<NativePickerRowProps, 'label'> & { expanded: boolean; onDismiss: () => void }

// Android only (see NativePickerRow.android.tsx); the iPhone's row has SwiftUI's own menu
export const NativePickerMenu = (_: NativePickerMenuProps) => null

// iPhone: the label, then SwiftUI's menu picker on the right, as in Settings
const NativePickerRow = ({ label, value, options, onChange }: NativePickerRowProps) => (
  <Row alignment='center'>
    <Text>{label}</Text>
    <Spacer />
    <Picker selectedValue={value} accessibilityLabel={label} onValueChange={onChange}>
      {options.map((option) => (
        <Picker.Item key={option.value} label={option.label} value={option.value} />
      ))}
    </Picker>
  </Row>
)

export default NativePickerRow
