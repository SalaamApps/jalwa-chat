import { DropdownMenu, SelectableDropdownMenuItem, Text, useMaterialColors } from '@expo/ui/jetpack-compose'

import type { NativePickerMenuProps, NativePickerRowProps } from './NativePickerRow.tsx'

// Android: the settings row is a field group ListItem (see SettingsView). This is its supporting text, the current
// choice as Android's own settings show it, with the menu opening under it. The universal Picker draws a full text
// field instead, which makes each row twice as tall
export const NativePickerMenu = ({ expanded, value, options, onChange, onDismiss }: NativePickerMenuProps) => {
  const colors = useMaterialColors()
  return (
    <DropdownMenu expanded={expanded} onDismissRequest={onDismiss}>
      <DropdownMenu.Trigger>
        <Text color={colors.onSurfaceVariant}>{options.find((option) => option.value === value)?.label ?? ''}</Text>
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {options.map((option) => (
          <SelectableDropdownMenuItem
            key={option.value}
            selected={option.value === value}
            onClick={() => {
              onChange(option.value)
              onDismiss()
            }}
          >
            <SelectableDropdownMenuItem.Text>
              <Text>{option.label}</Text>
            </SelectableDropdownMenuItem.Text>
          </SelectableDropdownMenuItem>
        ))}
      </DropdownMenu.Items>
    </DropdownMenu>
  )
}

// The iPhone's whole row; Android builds the row in SettingsView and uses only the menu above
const NativePickerRow = (_: NativePickerRowProps) => null

export default NativePickerRow
