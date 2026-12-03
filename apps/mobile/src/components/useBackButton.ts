import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { BackHandler } from 'react-native'

/**
 * Android's back button, for what opens over a screen without being one, such as a room's thread. Only while the screen
 * is the one showing, so it never takes a back meant for a screen pushed over it. `onBack` is null while nothing is open.
 */
const useBackButton = (onBack: (() => void) | null) => {
  useFocusEffect(
    useCallback(() => {
      if (!onBack) return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack()
        return true
      })
      return () => {
        subscription.remove()
      }
    }, [onBack]),
  )
}

export default useBackButton
