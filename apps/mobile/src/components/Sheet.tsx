import BottomSheet, { BottomSheetView } from '@expo/ui/community/bottom-sheet'
import { type ReactNode, useRef } from 'react'
import { Platform, StyleSheet, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import useTheme from '../theme/useTheme.ts'

type Props = {
  visible: boolean
  onClose: () => void
  children: ReactNode
}

// iOS cannot present a sheet while another, or a menu, is still going away, so a sheet that follows one waits this long
const SHEET_DISMISS_MS = 400

// Material 3 sheets stop at this width on tablets and open foldables; iOS form sheets are narrower still
const SHEET_MAX_WIDTH = 640

export const afterSheetCloses = (open: () => void) => {
  setTimeout(open, Platform.OS === 'ios' ? SHEET_DISMISS_MS : 0)
}

// The platform's own sheet: SwiftUI on iPhone and Material 3 on Android, sized to its content
const Sheet = ({ visible, onClose, children }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  // The sheet says it closed once its animation ends, which can be after the app moved on to another sheet. Only a
  // close while it is still meant to be open, such as a swipe down, is passed on
  const isVisible = useRef(visible)
  isVisible.current = visible

  return (
    <BottomSheet
      index={visible ? 0 : -1}
      enablePanDownToClose
      backgroundStyle={{ backgroundColor: theme.surfaceRaised }}
      onClose={() => {
        if (isVisible.current) onClose()
      }}
    >
      <BottomSheetView
        // The library lays content out at the window's width, which spills past a wide screen's narrower sheet
        style={[styles.content, { width: Math.min(width, SHEET_MAX_WIDTH), paddingBottom: insets.bottom + 12 }]}
      >
        {children}
      </BottomSheetView>
    </BottomSheet>
  )
}

export default Sheet

const styles = StyleSheet.create({
  content: { alignSelf: 'center', paddingTop: 8, paddingHorizontal: 16, gap: 8 },
})
