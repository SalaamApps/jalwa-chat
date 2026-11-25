import {
  authenticateAsync,
  AuthenticationType,
  getEnrolledLevelAsync,
  hasHardwareAsync,
  SecurityLevel,
  supportedAuthenticationTypesAsync,
} from 'expo-local-authentication'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

export type Biometrics = { label: string; icon: 'faceid' | 'finger-print' }

// What the phone unlocks with, by its own name, or null when it has none set up that is strong enough
const biometricsOf = async (): Promise<Biometrics | null> => {
  // Android's weak face unlock can take a photo, so only class 3 counts; Face ID and Touch ID always are
  if (!(await hasHardwareAsync()) || (await getEnrolledLevelAsync()) < SecurityLevel.BIOMETRIC_STRONG) return null

  const types = await supportedAuthenticationTypesAsync()
  const isIos = Platform.OS === 'ios'
  if (types.includes(AuthenticationType.FACIAL_RECOGNITION)) {
    return { label: isIos ? 'Face ID' : 'Face unlock', icon: 'faceid' }
  }
  if (types.includes(AuthenticationType.FINGERPRINT)) {
    return { label: isIos ? 'Touch ID' : 'Fingerprint', icon: 'finger-print' }
  }
  return null
}

export const useBiometrics = () => {
  const [biometrics, setBiometrics] = useState<Biometrics | null>(null)

  useEffect(() => {
    biometricsOf()
      .then(setBiometrics)
      .catch((error: unknown) => {
        console.warn('[LOCK] Could not tell what the phone unlocks with', error)
      })
  }, [])

  return biometrics
}

// Face ID or a fingerprint, never the phone's own passcode, which a child using the phone may well know
export const authenticate = async (prompt: string) => {
  const result = await authenticateAsync({
    promptMessage: prompt,
    cancelLabel: 'Use passcode',
    disableDeviceFallback: true,
    biometricsSecurityLevel: 'strong',
  })
  return result.success
}
