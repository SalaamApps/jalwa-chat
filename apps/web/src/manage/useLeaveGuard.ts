import { useBlocker } from '@tanstack/react-router'

import { useConfirm } from '../components/ConfirmContext.tsx'

/**
 * Asks before leaving the page while sign-in slips are being made or are still on screen, as the backend keeps only a
 * hash of each password and shows the slip once. Covers links inside the app, the back button, and closing the tab.
 */
const useLeaveGuard = (isActive: boolean) => {
  const confirm = useConfirm()

  useBlocker({
    disabled: !isActive,
    enableBeforeUnload: isActive,
    shouldBlockFn: async ({ current, next }) => {
      // A filter in the address changes the search only, and stays on the page
      if (current.pathname === next.pathname) return false
      const isLeaving = await confirm({
        title: 'Leave without the slips?',
        description: 'The new passwords show only here, once. Leaving loses them, so they’d need resetting again.',
        confirmLabel: 'Leave',
        isDestructive: true,
      })
      return !isLeaving
    },
  })
}

export default useLeaveGuard
