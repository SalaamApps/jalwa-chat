import type { SignInSlip } from '@jalwa/shared/signInSlips'
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera'
import { useEffect, useRef, useState } from 'react'
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import { slipOfScanned } from '../links.ts'

type Props = { visible: boolean; onScanned: (slip: SignInSlip) => void; onClose: () => void }

const SCANNER_SETTINGS = { barcodeTypes: ['qr' as const] }

/**
 * The camera, reading the QR on a sign-in slip. It fills the form with the slip's details rather than signing in, so
 * the person sees whose account it is first. A QR that isn't a slip says so.
 */
const SlipScanner = ({ visible, onScanned, onClose }: Props) => {
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [message, setMessage] = useState<string | null>(null)
  // The camera reports the same code many times a second, so each is read once
  const lastScanned = useRef<string | null>(null)

  // Each time it opens, the same slip can be scanned again and the last message goes
  useEffect(() => {
    if (!visible) return
    lastScanned.current = null
    setMessage(null)
  }, [visible])

  const handleScanned = ({ data }: BarcodeScanningResult) => {
    if (data === lastScanned.current) return
    lastScanned.current = data
    const slip = slipOfScanned(data)
    if (!slip) {
      setMessage('That isn’t a Jalwa sign-in slip. Scan the QR on the slip from your school.')
      return
    }
    onScanned(slip)
  }

  const renderBody = () => {
    if (!permission) return null
    if (!permission.granted) {
      return (
        <View style={styles.permission}>
          <Text style={styles.text}>Jalwa needs the camera to read the QR on your sign-in slip.</Text>
          <Button
            testID='slip-scanner-allow'
            label={permission.canAskAgain ? 'Allow the camera' : 'Open Settings'}
            onPress={() => {
              if (permission.canAskAgain) void requestPermission()
              else void Linking.openSettings()
            }}
          />
        </View>
      )
    }
    return (
      <CameraView
        style={StyleSheet.absoluteFill}
        facing='back'
        barcodeScannerSettings={SCANNER_SETTINGS}
        onBarcodeScanned={handleScanned}
      />
    )
  }

  return (
    <Modal visible={visible} animationType='slide' presentationStyle='fullScreen' onRequestClose={onClose}>
      <View style={styles.screen}>
        {renderBody()}
        <Pressable
          testID='slip-scanner-close'
          accessibilityRole='button'
          accessibilityLabel='Close'
          hitSlop={12}
          style={[styles.close, { top: insets.top + 12 }]}
          onPress={onClose}
        >
          <Icon name='close-circle' size={36} color='#fff' />
        </Pressable>
        <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
          <Text style={styles.text} accessibilityLiveRegion='polite'>
            {message ?? 'Point the camera at the QR on the sign-in slip.'}
          </Text>
        </View>
      </View>
    </Modal>
  )
}

export default SlipScanner

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  permission: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  close: { position: 'absolute', left: 16 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 24, paddingTop: 16 },
  text: { color: '#fff', fontSize: 17, textAlign: 'center' },
})
