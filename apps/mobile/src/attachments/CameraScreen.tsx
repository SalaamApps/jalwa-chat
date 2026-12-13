import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera'
import { Image } from 'expo-image'
import { Asset } from 'expo-media-library'
import { FILE_MAX_BYTES } from '@jalwa/shared/limits'
import { useEffect, useRef, useState } from 'react'
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { sizeOf } from './files.ts'
import { formatDuration } from '@jalwa/client/fileSizes'
import { contentTypeOf, type PickedFile } from './pickedFiles.ts'
import useRecentMedia from './useRecentMedia.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  onCapture: (file: PickedFile) => void
  onClose: () => void
}

// A press held this long starts a video, as in WhatsApp
const HOLD_MS = 350
// The camera reconfigures for video before it can record
const VIDEO_READY_MS = 300
const VIDEO_MAX_SECONDS = 10 * 60

/**
 * The camera, full screen: tap the shutter for a photo, hold it for a video, which stops when let go. Flip, flash, and
 * the newest photos along the bottom to pick one instead.
 */
const CameraScreen = ({ onCapture, onClose }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const camera = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [microphone, requestMicrophone] = useMicrophonePermissions()
  // The strip shows the library only if Jalwa may already see it; the camera asks for nothing more
  const recent = useRecentMedia(true, { mayAsk: false })
  const [facing, setFacing] = useState<'back' | 'front'>('back')
  const [flash, setFlash] = useState<'off' | 'on'>('off')
  const [mode, setMode] = useState<'picture' | 'video'>('picture')
  const [recordingSince, setRecordingSince] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // Kept in refs, as the room redraws often and a recording must not restart or stop with it
  const capture = useRef(onCapture)
  capture.current = onCapture
  const isHolding = useRef(false)
  const isRecording = useRef(false)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission()
  }, [permission, requestPermission])

  // The microphone is asked for on opening, as a prompt during a hold would lose the finger lifting
  useEffect(() => {
    if (permission?.granted && microphone && !microphone.granted && microphone.canAskAgain) void requestMicrophone()
  }, [permission?.granted, microphone, requestMicrophone])

  // Closing mid-video stops it
  useEffect(
    () => () => {
      if (isRecording.current) camera.current?.stopRecording()
    },
    [],
  )

  // The time recorded so far, by the second
  useEffect(() => {
    if (recordingSince === null) return
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 500)
    return () => {
      clearInterval(timer)
    }
  }, [recordingSince])

  // Once the camera is set for video, it records until the shutter is let go
  useEffect(() => {
    if (mode !== 'video') return
    const timer = setTimeout(() => {
      // Let go while the camera was getting ready
      if (!isHolding.current || !camera.current) {
        setMode('picture')
        return
      }
      const started = Date.now()
      isRecording.current = true
      setRecordingSince(started)
      camera.current
        .recordAsync({ maxDuration: VIDEO_MAX_SECONDS, maxFileSize: FILE_MAX_BYTES })
        .then((video) => {
          if (!video) return
          const name = Platform.OS === 'ios' ? 'video.mov' : 'video.mp4'
          capture.current({
            uri: video.uri,
            name,
            contentType: contentTypeOf(name),
            sizeBytes: sizeOf(video.uri),
            durationMs: Date.now() - started,
          })
        })
        .catch((error: unknown) => {
          console.warn('[CAMERA] Could not record', error)
        })
        .finally(() => {
          isRecording.current = false
          setRecordingSince(null)
          setMode('picture')
        })
    }, VIDEO_READY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [mode])

  const takePhoto = async () => {
    const photo = await camera.current?.takePictureAsync({ quality: 1 })
    if (!photo) return
    capture.current({
      uri: photo.uri,
      name: 'photo.jpg',
      contentType: 'image/jpeg',
      sizeBytes: sizeOf(photo.uri),
      width: photo.width,
      height: photo.height,
    })
  }

  const startVideo = () => {
    isHolding.current = true
    setMode('video')
  }

  const stopVideo = () => {
    isHolding.current = false
    if (isRecording.current) camera.current?.stopRecording()
  }

  const handlePressIn = () => {
    // A video still saving takes no new press
    if (mode === 'video') return
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null
      startVideo()
    }, HOLD_MS)
  }

  const handlePressOut = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current)
      holdTimer.current = null
      takePhoto().catch((error: unknown) => {
        console.warn('[CAMERA] Could not take the photo', error)
      })
      return
    }
    stopVideo()
  }

  if (permission && !permission.granted) {
    return (
      <Modal visible animationType='slide' onRequestClose={onClose}>
        <View style={[styles.screen, styles.center, { paddingTop: insets.top }]}>
          <Text style={styles.ask}>To take photos and videos here, allow Jalwa to use the camera.</Text>
          <Pressable
            accessibilityRole='button'
            style={[styles.askButton, { backgroundColor: theme.accent }]}
            onPress={() => {
              if (permission.canAskAgain) void requestPermission()
              else void Linking.openSettings()
            }}
          >
            <Text style={{ color: theme.onAccent, fontWeight: '700' }}>
              {permission.canAskAgain ? 'Allow the camera' : 'Open Settings'}
            </Text>
          </Pressable>
          <Pressable accessibilityRole='button' hitSlop={10} onPress={onClose}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>
    )
  }

  return (
    <Modal visible animationType='slide' onRequestClose={onClose} supportedOrientations={['portrait']}>
      <View style={styles.screen}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash}
          enableTorch={mode === 'video' && flash === 'on'}
          mode={mode}
          mute={!microphone?.granted}
        />
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <Pressable
            testID='camera-close'
            accessibilityRole='button'
            accessibilityLabel='Close'
            hitSlop={10}
            onPress={onClose}
          >
            <Icon name='close' size={28} color='#ffffff' />
          </Pressable>
          {recordingSince !== null && (
            <View style={styles.recordingInfo} accessibilityLiveRegion='polite'>
              <Text style={styles.timer}>{formatDuration(Math.max(0, now - recordingSince))}</Text>
              {!microphone?.granted && <Text style={styles.muted}>No sound: Jalwa can’t use the microphone</Text>}
            </View>
          )}
          <Pressable
            testID='camera-flash'
            accessibilityRole='switch'
            accessibilityLabel='Flash'
            accessibilityState={{ checked: flash === 'on' }}
            hitSlop={10}
            onPress={() => {
              setFlash((current) => (current === 'on' ? 'off' : 'on'))
            }}
          >
            <Icon name={flash === 'on' ? 'flash' : 'flash-off'} size={26} color='#ffffff' />
          </Pressable>
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recent}>
            {recent.media.slice(0, 20).map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole='button'
                accessibilityLabel={item.isVideo ? 'Send this video' : 'Send this photo'}
                onPress={() => {
                  new Asset(item.id)
                    .getUri()
                    .then((uri) => {
                      capture.current({
                        uri,
                        name: item.name,
                        contentType: contentTypeOf(item.name, item.isVideo ? 'video/quicktime' : 'image/jpeg'),
                        sizeBytes: sizeOf(uri),
                        width: item.width,
                        height: item.height,
                        durationMs: item.durationMs,
                      })
                    })
                    .catch((error: unknown) => {
                      console.warn('[CAMERA] Could not read the photo', error)
                    })
                }}
              >
                <Image source={{ uri: item.previewUri }} style={styles.recentTile} contentFit='cover' />
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.controls}>
            <View style={styles.side} />
            <Pressable
              testID='camera-shutter'
              accessibilityRole='button'
              accessibilityLabel='Take a photo'
              accessibilityHint='Hold to record a video'
              // Screen readers can't hold it, so recording starts and stops as an action
              accessibilityActions={[
                { name: 'video', label: recordingSince === null ? 'Start recording a video' : 'Stop recording' },
              ]}
              onAccessibilityAction={() => {
                if (recordingSince === null) startVideo()
                else stopVideo()
              }}
              style={[styles.shutter, recordingSince !== null && styles.recording]}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
            />
            <Pressable
              testID='camera-flip'
              style={styles.side}
              accessibilityRole='button'
              accessibilityLabel='Switch camera'
              hitSlop={10}
              onPress={() => {
                setFacing((current) => (current === 'back' ? 'front' : 'back'))
              }}
            >
              <Icon name='camera-reverse' size={30} color='#ffffff' />
            </Pressable>
          </View>
          <Text style={styles.hint}>Tap for a photo, hold for a video</Text>
        </View>
      </View>
    </Modal>
  )
}

export default CameraScreen

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  ask: { color: '#ffffff', fontSize: 17, textAlign: 'center' },
  askButton: { borderRadius: 24, paddingHorizontal: 20, paddingVertical: 12 },
  cancel: { color: '#adb5bd', fontSize: 16 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  recordingInfo: { alignItems: 'center', gap: 4 },
  muted: { color: '#ffffff', fontSize: 12, backgroundColor: '#00000088', borderRadius: 6, paddingHorizontal: 6 },
  timer: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
    backgroundColor: '#e03131',
    borderRadius: 6,
    paddingHorizontal: 8,
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12 },
  recent: { gap: 4, paddingHorizontal: 12 },
  recentTile: { width: 56, height: 56, borderRadius: 6 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  side: { width: 48, alignItems: 'center' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#ffffff' },
  recording: { backgroundColor: '#e03131', borderColor: '#ffc9c9' },
  hint: { color: '#dee2e6', fontSize: 13, textAlign: 'center' },
})
