import { Easing } from 'react-native-reanimated'

// A plain ease-out like the system's own animations: no overshoot or bounce
export const SETTLE_TIMING = { duration: 250, easing: Easing.out(Easing.cubic) }
