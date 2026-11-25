import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType } from 'expo-network'
import * as SecureStore from 'expo-secure-store'
import { useSyncExternalStore } from 'react'

// A setting for this phone, not the account, as a phone on a small data plan is the reason for it
const KEY = 'jalwa.wifiOnlyMedia'

// Null until read from storage, and the network's kind until first known
let isWifiOnly: boolean | null = null
let isOnWifi: boolean | null = null
// Bumped when a photo is downloaded on purpose, such as in the viewer, so the room's copies of it show too
let downloaded = 0
const listeners = new Set<() => void>()
const tell = () => {
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Wi-Fi and a cable count; anything else, such as mobile data or a VPN over it, may cost the person
const isFree = (type: NetworkStateType | undefined) =>
  type === NetworkStateType.WIFI || type === NetworkStateType.ETHERNET

void SecureStore.getItemAsync(KEY)
  .then((stored) => {
    isWifiOnly = stored === 'true'
    tell()
  })
  .catch((error: unknown) => {
    isWifiOnly = false
    tell()
    console.warn('[SETTINGS] Could not read the media download setting', error)
  })
void getNetworkStateAsync().then((state) => {
  isOnWifi = isFree(state.type)
  tell()
})
addNetworkStateListener((state) => {
  isOnWifi = isFree(state.type)
  tell()
})

export const setWifiOnlyMedia = (value: boolean) => {
  isWifiOnly = value
  tell()
  SecureStore.setItemAsync(KEY, String(value)).catch((error: unknown) => {
    console.warn('[SETTINGS] Could not keep the media download setting', error)
  })
}

export const markDownloaded = () => {
  downloaded += 1
  tell()
}

/** Whether photos and videos download by themselves only on Wi-Fi; on mobile data they wait until opened. */
export const useWifiOnlyMedia = () => useSyncExternalStore(subscribe, () => isWifiOnly === true)

/**
 * Whether a photo or video should wait rather than download now: the setting is on, or not yet read, and the phone
 * isn't on Wi-Fi, or isn't known to be. With the setting off, nothing waits once it's read.
 */
export const useMediaWaitsForWifi = () =>
  useSyncExternalStore(subscribe, () => isWifiOnly !== false && isOnWifi !== true)

// Changes when a photo was downloaded on purpose, for the copies of it elsewhere to look again
export const useDownloadedVersion = () => useSyncExternalStore(subscribe, () => downloaded)
