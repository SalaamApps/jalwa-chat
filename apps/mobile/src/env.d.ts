/// <reference types="expo/types" />

// Images imported as modules, which Metro turns into an image source. Checked in, unlike the expo-env.d.ts that expo
// start writes, so a clean checkout typechecks
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native'

  const source: ImageSourcePropType
  export default source
}
