import { useCallback, useEffect, useState } from 'react'
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import Icon from './Icon.tsx'

// Android E2E runs keep it longer, as a tap there waits out the changing countdown for about 10 seconds. iPhone runs
// keep the real 5 seconds
const UNDO_SECONDS = process.env.EXPO_PUBLIC_E2E === '1' && Platform.OS === 'android' ? 30 : 5

type Offer = { id: number; text: string; onUndo: () => void }

/**
 * Undo in place of "are you sure?": after something is ticked off or removed, a bar says so and offers Undo for a few
 * seconds, counting down, with an X to close it. A new offer replaces the last, so ticking off several stays quick.
 * Render `undoBar` last in a screen that fills its parent.
 */
const useUndo = () => {
  const [offer, setOffer] = useState<Offer | null>(null)

  const offerUndo = useCallback((text: string, onUndo: () => void) => {
    setOffer({ id: Date.now(), text, onUndo })
    AccessibilityInfo.announceForAccessibility(`${text} Undo is available.`)
  }, [])

  const close = useCallback(() => {
    setOffer(null)
  }, [])

  const undoBar = offer && <UndoBar key={offer.id} offer={offer} onClose={close} />
  return { offerUndo, undoBar }
}

export default useUndo

const UndoBar = ({ offer, onClose }: { offer: Offer; onClose: () => void }) => {
  const [secondsLeft, setSecondsLeft] = useState(UNDO_SECONDS)

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((seconds) => seconds - 1)
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (secondsLeft <= 0) onClose()
  }, [secondsLeft, onClose])

  // The safe area of the view itself, which on a tab takes in the tab bar floating over it
  return (
    <SafeAreaView edges={['bottom']} style={styles.place} pointerEvents='box-none'>
      <View style={styles.bar} accessibilityLiveRegion='polite'>
        <Text style={styles.count} accessibilityLabel={`${String(secondsLeft)} seconds to undo`}>
          {secondsLeft}
        </Text>
        <Text style={styles.text} numberOfLines={1}>
          {offer.text}
        </Text>
        <Pressable
          testID='undo'
          accessibilityRole='button'
          hitSlop={8}
          onPress={() => {
            offer.onUndo()
            onClose()
          }}
        >
          <Text style={styles.undo}>Undo</Text>
        </Pressable>
        <Pressable
          testID='undo-close'
          accessibilityRole='button'
          accessibilityLabel='Close'
          hitSlop={8}
          onPress={onClose}
        >
          <Icon name='close' size={20} color='#ffffff' />
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: {
    margin: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#25252d',
  },
  count: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#ffffff80',
    color: '#ffffff',
    textAlign: 'center',
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  text: { flex: 1, color: '#ffffff', fontSize: 15 },
  undo: { color: '#a5b4fc', fontSize: 15, fontWeight: '700' },
})
