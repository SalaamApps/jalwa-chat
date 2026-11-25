import { toggleable } from '@expo/ui/jetpack-compose/modifiers'

// Makes a whole field group row a switch, so a screen reader reads it as one, with its state
const toggleRowModifiers = (value: boolean, onChange: (value: boolean) => void) => [
  toggleable(
    value,
    () => {
      onChange(!value)
    },
    { role: 'switch' },
  ),
]

export default toggleRowModifiers
