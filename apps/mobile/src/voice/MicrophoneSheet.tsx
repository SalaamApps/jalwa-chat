import { StyleSheet, Text } from 'react-native'
import type { useAudioInput } from 'react-native-audio-api'

import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  visible: boolean
  inputs: ReturnType<typeof useAudioInput>
  onClose: () => void
}

/** The microphones the phone has now, such as its own, a headset's or a car's, to record the note from. */
const MicrophoneSheet = ({ visible, inputs, onClose }: Props) => {
  const theme = useTheme()

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={[styles.title, { color: theme.text }]}>Record from</Text>
      {inputs.availableInputs.map((input) => (
        <SheetAction
          key={input.id}
          testID={`microphone-${input.name}`}
          icon={input.id === inputs.currentInput?.id ? 'checkmark' : 'mic'}
          label={input.name}
          onPress={() => {
            // The note moves to it at once and goes on in the same file
            inputs.selectInput(input).catch((error: unknown) => {
              console.warn('[VOICE] Could not change the microphone', error)
            })
            onClose()
          }}
        />
      ))}
    </Sheet>
  )
}

export default MicrophoneSheet

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center', paddingVertical: 6 },
})
