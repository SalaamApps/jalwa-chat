import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Platform } from 'react-native'

import { MATERIAL_SYMBOL_FONTS } from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

const RootLayout = () => {
  const theme = useTheme()

  // Android draws Material Symbols from these fonts; not awaited, as an icon shows once its font is in
  useFonts(Platform.OS === 'android' ? MATERIAL_SYMBOL_FONTS : {})

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.background },
          headerTintColor: theme.accent,
          headerTitleStyle: { color: theme.text },
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Screen name='index' options={{ headerShown: false }} />
      </Stack>
    </>
  )
}

export default RootLayout
