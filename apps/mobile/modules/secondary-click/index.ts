import { requireNativeView } from 'expo'
import type { ViewProps } from 'react-native'

export type SecondaryClickViewProps = ViewProps & {
  // A right-click on the view: from a mouse on a tablet or Chromebook, or in the app on a Mac
  onSecondaryClick: () => void
}

/** A view that hears a right-click, for what a long-press opens on a touch screen. */
const SecondaryClickView = requireNativeView<SecondaryClickViewProps>('SecondaryClick')

export default SecondaryClickView
