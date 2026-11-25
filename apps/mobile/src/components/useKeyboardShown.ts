import { useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'

// Whether the keyboard is up, as it starts to show on iPhone and once shown on Android, which has no "will" events
const useKeyboardShown = () => {
  const [isShown, setShown] = useState(false)

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      setShown(true)
    })
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setShown(false)
    })
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  return isShown
}

export default useKeyboardShown
