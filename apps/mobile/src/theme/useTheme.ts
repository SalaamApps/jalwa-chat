import { useColorScheme } from 'react-native'

// Indigo, the web client's colour
const ACCENT = { light: '#4f46e5', dark: '#8b8cf8' }

// The logo's violet, for the mark itself; the accent is for everything people tap
const BRAND = { light: '#5636A8', dark: '#B9A6F0' }

const LIGHT = {
  background: '#ffffff',
  surface: '#f4f4f7',
  surfaceRaised: '#ffffff',
  text: '#17171c',
  textMuted: '#62626e',
  line: '#e4e4ea',
  pressed: '#ececf1',
  bubbleIn: '#f0f0f4',
  danger: '#d92d20',
  success: '#067647',
  warning: '#b54708',
  chatBackground: '#f7f6f3',
  scrim: 'rgba(10, 10, 20, 0.35)',
}

const DARK: typeof LIGHT = {
  background: '#0f0f13',
  surface: '#1b1b22',
  surfaceRaised: '#23232c',
  text: '#ececf1',
  textMuted: '#9c9cab',
  line: '#2b2b35',
  pressed: '#25252e',
  bubbleIn: '#22222b',
  danger: '#ff6b5e',
  success: '#47cd89',
  warning: '#f5b54a',
  chatBackground: '#0b0b0f',
  scrim: 'rgba(0, 0, 0, 0.55)',
}

export type Theme = typeof LIGHT & { isDark: boolean; accent: string; onAccent: string; brand: string }

// The app follows the phone's light or dark setting; there is no in-app choice
const useTheme = (): Theme => {
  const isDark = useColorScheme() === 'dark'

  return {
    ...(isDark ? DARK : LIGHT),
    isDark,
    accent: isDark ? ACCENT.dark : ACCENT.light,
    brand: isDark ? BRAND.dark : BRAND.light,
    onAccent: isDark ? DARK.background : LIGHT.background,
  }
}

export default useTheme
