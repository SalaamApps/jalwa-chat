import { useWindowDimensions } from 'react-native'

// Wide enough for a list and a room side by side: tablets, open foldables, and phones on their side
const WIDE_MIN_WIDTH = 700

/** Whether the screen shows the list and the open room side by side, with the tabs under the list. */
const useIsWide = () => useWindowDimensions().width >= WIDE_MIN_WIDTH

export default useIsWide
