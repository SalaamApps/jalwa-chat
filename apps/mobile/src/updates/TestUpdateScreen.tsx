import * as Updates from 'expo-updates'
import { useState } from 'react'
import { Alert, View } from 'react-native'

import Button from '../components/Button.tsx'
import FormScreen from '../components/FormScreen.tsx'
import { leaveTestChannel, switchToTestChannel, testChannelOf } from './updateChannel.ts'

type Props = {
  channel: string
  onClose: () => void
}

/**
 * Offers to switch the app to a channel's updates, from a test update link or its QR, so a few people can try a change
 * before everyone gets it. Nothing in the app links here.
 */
const TestUpdateScreen = ({ channel, onClose }: Props) => {
  const [isSwitching, setIsSwitching] = useState(false)
  const testChannel = testChannelOf()

  if (!Updates.isEnabled) {
    return (
      <FormScreen title='Test versions aren’t available' lede='This copy of Jalwa can’t take test versions.'>
        <Button label='Close' onPress={onClose} />
      </FormScreen>
    )
  }

  if (testChannel === channel) {
    return (
      <FormScreen
        title='You’re on this test version'
        lede={`Jalwa already takes its updates from ${channel}. You can go back to the normal version here or in Settings.`}
      >
        <View>
          <Button
            testID='test-update-leave'
            label='Back to the normal version'
            busy={isSwitching}
            onPress={() => {
              setIsSwitching(true)
              void leaveTestChannel().finally(() => {
                setIsSwitching(false)
              })
            }}
          />
          <Button label='Close' variant='plain' disabled={isSwitching} onPress={onClose} />
        </View>
      </FormScreen>
    )
  }

  const handleSwitch = async () => {
    setIsSwitching(true)
    try {
      const result = await switchToTestChannel(channel)
      if (result === 'nothing-there') {
        Alert.alert('Nothing to test yet', `There’s no test version on ${channel} for this version of Jalwa.`)
      } else if (result === 'failed') {
        Alert.alert('That didn’t work', 'Check your connection and try again.')
      }
    } finally {
      setIsSwitching(false)
    }
  }

  return (
    <FormScreen
      title='Try a test version'
      lede={`This switches Jalwa to the test version on ${channel}, which may not be finished. You can go back to the normal version in Settings.`}
    >
      <View>
        <Button
          testID='test-update-switch'
          label='Switch to the test version'
          busy={isSwitching}
          onPress={() => void handleSwitch()}
        />
        <Button label='Cancel' variant='plain' disabled={isSwitching} onPress={onClose} />
      </View>
    </FormScreen>
  )
}

export default TestUpdateScreen
