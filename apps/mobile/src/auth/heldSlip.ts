import type { SignInSlip } from '@jalwa/shared/signInSlips'
import { useSyncExternalStore } from 'react'

// How long a slip waits for a sign-in form to show it again, as the screen can mount more than once as it opens
const REMOUNT_GRACE_MS = 1000 // 1 sec

/**
 * A sign-in slip from a link, such as its QR scanned with the phone's camera, for the sign-in form: the one on
 * Welcome, or Add an account when someone is signed in. Held until it's used, set aside with Cancel or by signing in
 * with email, or the form goes away by any other way, such as a swipe, so its password never fills a later sign-in.
 */
let held: SignInSlip | null = null
const listeners = new Set<() => void>()
let clearTimer: ReturnType<typeof setTimeout> | null = null

const set = (slip: SignInSlip | null) => {
  held = slip
  for (const listener of listeners) listener()
}

export const holdSlip = (slip: SignInSlip) => {
  set(slip)
}

export const clearHeldSlip = () => {
  set(null)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (clearTimer) clearTimeout(clearTimer)
  clearTimer = null
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    clearTimer = setTimeout(() => {
      clearTimer = null
      if (listeners.size === 0) held = null
    }, REMOUNT_GRACE_MS)
  }
}

export const useHeldSlip = () => useSyncExternalStore(subscribe, () => held)
