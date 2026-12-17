import { useMemo } from 'react'
import { View } from 'react-native'

import reminderItemsOf from '@jalwa/client/reminderItemsOf'
import ReminderSheet from './ReminderSheet.tsx'
import SavedRow from './SavedRow.tsx'
import useSavedRows from './useSavedRows.ts'
import SectionedSwipeList from '../components/SectionedSwipeList.tsx'
import { EmptyTab } from '../shell/TabScreen.tsx'

/**
 * The Reminders tab: saved messages with a time, by day, with done ones last. Swipe right for Done, left to snooze for
 * an hour, until tomorrow morning or next Monday; long-press to pick another time.
 */
const RemindersList = () => {
  const { saved, isLoading, now, extraData, rowProps, changing, stopChanging, undoBar } = useSavedRows()
  const items = useMemo(() => reminderItemsOf(saved, now), [saved, now])

  return (
    <View style={{ flex: 1 }}>
      {!isLoading && items.length === 0 ? (
        <EmptyTab
          icon='alarm-outline'
          text='Hold a message and choose Remind me, and it will show here when it is due.'
        />
      ) : (
        <SectionedSwipeList
          items={items}
          extraData={extraData}
          renderRow={(row) => <SavedRow saved={row.saved} mode='reminder' {...rowProps} />}
        />
      )}
      <ReminderSheet saved={changing} onClose={stopChanging} />
      {undoBar}
    </View>
  )
}

export default RemindersList
