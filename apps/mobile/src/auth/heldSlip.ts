import type { SignInSlip } from '@jalwa/shared/signInSlips'
import { useSyncExternalStore } from 'react'

/**
 * A sign-in slip from a link, such as its QR scanned with the phone's camera, for the sign-in form: the one on
 * Welcome, or Add an account when someone is signed in. Held until it's used, or set aside with Cancel or by signing in
 * with email, as the screen can mount more than once as it opens.
 */
let held: SignInSlip | null = null
const listeners = new Set<() => void>()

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
  return () => {
    listeners.delete(listener)
  }
}

export const useHeldSlip = () => useSyncExternalStore(subscribe, () => held)
