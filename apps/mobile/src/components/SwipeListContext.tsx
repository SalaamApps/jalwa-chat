import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'

type CloseRow = () => void

type SwipeListContextValue = {
  setScrollLocked: (locked: boolean) => void
  // Only one row stays open; opening another or scrolling closes it
  setOpenRow: (close: CloseRow | null) => void
  closeOpenRow: () => void
  closeOtherRows: (close: CloseRow) => void
  // Also true just after a fling stops, as the touch that stops it ends after the scroll does
  isScrolling: () => boolean
  listHandlers: {
    onScrollBeginDrag: () => void
    onMomentumScrollBegin: () => void
    onMomentumScrollEnd: () => void
    onScrollEndDrag: () => void
  }
}

const SwipeListContext = createContext<SwipeListContextValue | null>(null)

// How long after a scroll ends a tap still counts as stopping it
const SCROLL_SETTLE_MS = 150

// Kept apart so locking the scroll re-renders only what reads it, not every row's context
const ScrollEnabledContext = createContext(true)

/**
 * Wraps a list whose rows use SwipeRow. Spread `listHandlers` onto the list and pass `useListScrollEnabled()` as
 * `scrollEnabled`, so a row being swiped stops the list scrolling, a scroll closes the open row, and a tap that stops a
 * fling opens nothing.
 */
export const SwipeListProvider = ({ children }: { children: ReactNode }) => {
  const [scrollEnabled, setScrollEnabled] = useState(true)
  const openRowRef = useRef<CloseRow | null>(null)
  const isScrollingRef = useRef(false)
  const scrollEndedAtRef = useRef(0)

  const closeOpenRow = useCallback(() => {
    openRowRef.current?.()
    openRowRef.current = null
  }, [])

  const closeOtherRows = useCallback((close: CloseRow) => {
    if (!openRowRef.current || openRowRef.current === close) return
    openRowRef.current()
    openRowRef.current = null
  }, [])

  const setOpenRow = useCallback((close: CloseRow | null) => {
    if (openRowRef.current && openRowRef.current !== close) openRowRef.current()
    openRowRef.current = close
  }, [])

  const setScrollLocked = useCallback((locked: boolean) => {
    setScrollEnabled(!locked)
  }, [])

  const listHandlers = useMemo(
    () => ({
      onScrollBeginDrag: () => {
        isScrollingRef.current = true
        closeOpenRow()
      },
      onScrollEndDrag: () => {
        isScrollingRef.current = false
        scrollEndedAtRef.current = Date.now()
      },
      onMomentumScrollBegin: () => {
        isScrollingRef.current = true
      },
      onMomentumScrollEnd: () => {
        isScrollingRef.current = false
        scrollEndedAtRef.current = Date.now()
      },
    }),
    [closeOpenRow],
  )

  const isScrolling = useCallback(
    () => isScrollingRef.current || Date.now() - scrollEndedAtRef.current < SCROLL_SETTLE_MS,
    [],
  )

  const value = useMemo(
    () => ({ setScrollLocked, setOpenRow, closeOpenRow, closeOtherRows, isScrolling, listHandlers }),
    [setScrollLocked, setOpenRow, closeOpenRow, closeOtherRows, isScrolling, listHandlers],
  )

  return (
    <SwipeListContext value={value}>
      <ScrollEnabledContext value={scrollEnabled}>{children}</ScrollEnabledContext>
    </SwipeListContext>
  )
}

export const useSwipeList = () => useContext(SwipeListContext)

export const useListScrollEnabled = () => useContext(ScrollEnabledContext)
