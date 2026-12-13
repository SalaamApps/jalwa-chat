import { useSyncExternalStore } from 'react'

const subscribe = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
  }
}

// Whether the tab is in view, so messages that come while it's hidden aren't marked read
const usePageVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState === 'visible')

export default usePageVisible
