import * as Updates from 'expo-updates'
import { Alert, Image } from 'react-native'

import splashIcon from '../../assets/images/splash-icon.png'
import { isRecordingVoiceNote } from '../voice/useVoiceRecorder.ts'

// Looks like the splash screen, so a restart reads as the app opening again rather than a crash. Keep in step with
// expo-splash-screen's options in app.json
const SPLASH_ICON = Image.resolveAssetSource(splashIcon)
const RELOAD_SCREEN = {
  backgroundColor: '#5636A8',
  // As wide as the splash screen draws it; the file is larger
  image: SPLASH_ICON ? { url: SPLASH_ICON.uri, width: 200, height: 200 } : undefined,
  fade: true,
}

/** Whether the app can restart now. Drafts are already saved; a voice note being recorded is not, so it says so. */
export const canRestartNow = () => {
  if (!isRecordingVoiceNote()) return true

  Alert.alert('Finish your voice note first', 'Send it or throw it away, then try again.')
  return false
}

/** Restarts the app on the downloaded update, once it can. True once the restart is under way. */
const restartToUpdate = async () => {
  if (!canRestartNow()) return false

  try {
    await Updates.reloadAsync({ reloadScreenOptions: RELOAD_SCREEN })
    return true
  } catch (error) {
    console.error('[UPDATES] Could not restart', error)
    Alert.alert('That didn’t work', 'Close Jalwa and open it again to update.')
    return false
  }
}

export default restartToUpdate
