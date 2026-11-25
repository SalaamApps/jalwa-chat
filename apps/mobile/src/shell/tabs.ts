import type { Href } from 'expo-router'

import type { IconName } from '../components/Icon.tsx'

export type TabKey = 'index' | 'tasks' | 'reminders' | 'saved'

export type Tab = { key: TabKey; label: string; icon: IconName; activeIcon: IconName; href: Href }

// The four tabs, in order. Your accounts and settings are under your avatar in the tab header, not a tab
export const TABS: readonly Tab[] = [
  { key: 'index', label: 'Rooms', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles', href: '/' },
  { key: 'tasks', label: 'Tasks', icon: 'checkbox-outline', activeIcon: 'checkbox', href: '/tasks' },
  { key: 'reminders', label: 'Reminders', icon: 'alarm-outline', activeIcon: 'alarm', href: '/reminders' },
  { key: 'saved', label: 'Saved', icon: 'bookmark-outline', activeIcon: 'bookmark', href: '/saved' },
]
