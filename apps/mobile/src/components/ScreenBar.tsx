import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Icon from './Icon.tsx'
import useTheme from '../theme/useTheme.ts'

/** The bar along the top of a screen pushed over the tabs: back, then its title. */
const ScreenBar = ({ title, onBack, testID }: { title: string; onBack: () => void; testID?: string }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 4, borderBottomColor: theme.line, backgroundColor: theme.background },
      ]}
    >
      <Pressable
        testID={testID ?? 'screen-back'}
        accessibilityRole='button'
        accessibilityLabel='Back'
        hitSlop={8}
        onPress={onBack}
      >
        <Icon name='chevron-back' size={28} color={theme.accent} />
      </Pressable>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole='header' numberOfLines={1}>
        {title}
      </Text>
    </View>
  )
}

export default ScreenBar

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
})
