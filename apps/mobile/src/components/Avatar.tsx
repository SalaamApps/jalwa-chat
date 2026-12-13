import { StyleSheet, Text, View } from 'react-native'

import initialsOf from '@jalwa/client/initialsOf'
import useTheme from '../theme/useTheme.ts'

type Props = {
  name: string
  // The colour the initials take, on a pale wash of it. The accent when not given
  color?: string
  shape?: 'circle' | 'rounded'
  size?: number
}

// Initials in a circle for people and rooms, or a rounded square for workspaces. There are no profile photos
const Avatar = ({ name, color, shape = 'circle', size = 44 }: Props) => {
  const theme = useTheme()
  const tint = color ?? theme.accent

  return (
    <View
      accessible={false}
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: shape === 'circle' ? size / 2 : size * 0.28,
          // 18% of the colour, written as a hex alpha
          backgroundColor: `${tint}2e`,
        },
      ]}
    >
      <Text style={{ fontSize: size * 0.36, fontWeight: '700', color: tint }}>{initialsOf(name)}</Text>
    </View>
  )
}

export default Avatar

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
})
