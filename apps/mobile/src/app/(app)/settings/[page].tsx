import { Redirect, useLocalSearchParams } from 'expo-router'

import SettingsPage, { isSettingsPage } from '../../../settings/SettingsPages.tsx'

// One of the settings' own pages, by name, such as /settings/storage
const SettingsPageRoute = () => {
  const { page } = useLocalSearchParams<{ page: string }>()
  return isSettingsPage(page) ? <SettingsPage page={page} /> : <Redirect href='/settings' />
}

export default SettingsPageRoute
