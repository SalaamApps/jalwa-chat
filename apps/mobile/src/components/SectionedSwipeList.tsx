import { LegendList } from '@legendapp/list/react-native'
import type { ReactElement } from 'react'
import { StyleSheet, Text } from 'react-native'

import { SwipeListProvider, useListScrollEnabled, useSwipeList } from './SwipeListContext.tsx'
import useTheme from '../theme/useTheme.ts'

type Item = { type: string; key: string }
type Header = { type: 'header'; key: string; title: string }

type Props<Row extends Item> = {
  items: (Header | Row)[]
  renderRow: (row: Row) => ReactElement
  // What rows draw from besides their item, as Legend List caches a row by its item
  extraData: unknown
  header?: ReactElement
  empty?: ReactElement | null
}

const isHeader = (item: Item): item is Header => item.type === 'header'

const ListContent = <Row extends Item>({ items, renderRow, extraData, header, empty }: Props<Row>) => {
  const theme = useTheme()
  const swipeList = useSwipeList()
  const scrollEnabled = useListScrollEnabled()

  return (
    <LegendList
      data={items}
      keyExtractor={(item) => item.key}
      // Rows keep their own swipe state; a recycled row would show another half open
      recycleItems={false}
      extraData={extraData}
      estimatedItemSize={76}
      scrollEnabled={scrollEnabled}
      keyboardDismissMode='on-drag'
      ListHeaderComponent={header}
      ListEmptyComponent={empty ?? null}
      renderItem={({ item }) =>
        isHeader(item) ? (
          <Text accessibilityRole='header' style={[styles.section, { color: theme.textMuted }]}>
            {item.title}
          </Text>
        ) : (
          renderRow(item)
        )
      }
      {...swipeList?.listHandlers}
    />
  )
}

/** A list of SwipeRows under plain section headings, such as the Tasks, Reminders and Saved tabs. */
const SectionedSwipeList = <Row extends Item>(props: Props<Row>) => (
  <SwipeListProvider>
    <ListContent {...props} />
  </SwipeListProvider>
)

export default SectionedSwipeList

const styles = StyleSheet.create({
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
})
