import type { PowerSyncDatabase } from '@powersync/react-native'
import { AppState } from 'react-native'

import { ROOM_LIST_PRIORITY } from './firstSyncOf.ts'

/**
 * Times the first sync of a database, from the first data until everything is on the phone, and calls back with how
 * long it took. Counts only while data is coming in and the app is open, so waiting for a connection or a locked phone
 * adds nothing. Returns a function that stops it.
 */
// shortcut: a first sync the app was closed in the middle of isn't timed, as the part before is lost. Keep the time so
// far on the phone if too few devices report one
const timeFirstSync = (
  db: Pick<PowerSyncDatabase, 'currentStatus' | 'registerListener'>,
  onDone: (ms: number) => void,
) => {
  // Already synced, or begun the last time the app was open
  const atStart = db.currentStatus
  if (atStart.hasSynced || atStart.statusForPriority(ROOM_LIST_PRIORITY)?.hasSynced) return () => undefined

  let total = 0
  let countingSince: number | null = null

  const update = () => {
    // Not the clock, which can be set back part way
    const now = performance.now()
    if (countingSince !== null) total += now - countingSince
    const isComingIn = db.currentStatus.downloadProgress !== null && AppState.currentState !== 'background'
    countingSince = isComingIn ? now : null

    if (!db.currentStatus.hasSynced) return
    stop()
    onDone(Math.round(total))
  }

  const stopListening = db.registerListener({ statusChanged: update })
  const appState = AppState.addEventListener('change', update)
  const stop = () => {
    stopListening()
    appState.remove()
  }
  return stop
}

export default timeFirstSync
