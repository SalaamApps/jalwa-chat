import { useSyncExternalStore } from 'react'

// Tailwind's md breakpoint, where the sidebar and a room's side panel fit beside the page
const PHONE_QUERY = '(max-width: 767.98px)'

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => {
    query.removeEventListener('change', onChange)
  }
}

// Whether the screen is phone-sized, for what CSS alone can't change, such as what is mounted or can be focused
const useIsPhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches)

export default useIsPhone
