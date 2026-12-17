import * as Clipboard from 'expo-clipboard'
import { Linking, StyleSheet, Text } from 'react-native'

import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'

export type PhoneNumber = { text: string; phone: string }

type Props = {
  number: PhoneNumber | null
  onClose: () => void
}

const open = (url: string) => {
  Linking.openURL(url).catch((error: unknown) => {
    console.warn('[ROOM] Could not open the phone number', error)
  })
}

/**
 * What to do with a phone number tapped in a message: call it, text it, open it in WhatsApp, or copy it. WhatsApp
 * needs the country code, so it's offered only for a number written with a +.
 */
const PhoneSheet = ({ number, onClose }: Props) => {
  const theme = useTheme()
  const act = (then: (phone: string) => void) => () => {
    if (number) then(number.phone)
    onClose()
  }

  return (
    <Sheet visible={number !== null} onClose={onClose}>
      <Text style={[styles.title, { color: theme.text }]}>{number?.text}</Text>
      <SheetAction
        testID='phone-call'
        icon='call-outline'
        label='Call'
        onPress={act((phone) => {
          open(`tel:${phone}`)
        })}
      />
      <SheetAction
        testID='phone-message'
        icon='chatbubble-outline'
        label='Send a text message'
        onPress={act((phone) => {
          open(`sms:${phone}`)
        })}
      />
      {number?.phone.startsWith('+') && (
        <SheetAction
          testID='phone-whatsapp'
          icon='chatbubbles-outline'
          label='Open in WhatsApp'
          onPress={act((phone) => {
            open(`https://wa.me/${phone.slice(1)}`)
          })}
        />
      )}
      <SheetAction
        testID='phone-copy'
        icon='copy-outline'
        label='Copy the number'
        onPress={act(() => {
          if (number) void Clipboard.setStringAsync(number.text)
        })}
      />
    </Sheet>
  )
}

export default PhoneSheet

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center', paddingVertical: 6 },
})
