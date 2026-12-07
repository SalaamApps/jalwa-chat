import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import * as Updates from 'expo-updates'

import restartToUpdate, { canRestartNow } from './restartToUpdate.ts'

const CHANNEL_HEADER = 'expo-channel-name'

// What the build sends when asking for an update, which an override replaces whole
const BUILD_HEADERS: Record<string, string> = Constants.expoConfig?.updates?.requestHeaders ?? {}
const BUILD_CHANNEL = BUILD_HEADERS[CHANNEL_HEADER] ?? null

/** The test channel the app takes updates from, or null on its build's own. */
export const testChannelOf = (channel = Updates.channel): string | null =>
  Updates.isEnabled && channel && channel !== BUILD_CHANNEL ? channel : null

const headersFor = (channel: string | null) => (channel ? { ...BUILD_HEADERS, [CHANNEL_HEADER]: channel } : null)

// A restart keeps the link the app was opened with, which would offer the switch again, so the app notes when it
// restarts for one
const RESTARTED_AT_KEY = 'jalwa.testChannelRestartedAt'
const RESTART_LINK_WINDOW_MS = 60 * 1000 // a minute

const restartOnChannel = async () => {
  SecureStore.setItem(RESTARTED_AT_KEY, String(Date.now()))
  await restartToUpdate()
}

// Read and cleared as the app's code starts, which a restart also does, so only the launch straight after a switch
// passes over its link
const restartedAt = Number(SecureStore.getItem(RESTARTED_AT_KEY))
if (restartedAt) void SecureStore.deleteItemAsync(RESTARTED_AT_KEY)
const isLaunchAfterSwitch = Date.now() - restartedAt < RESTART_LINK_WINDOW_MS

/** Whether this launch is the restart a switch made, so its test update link is passed over. */
export const isRestartAfterSwitch = (): boolean => isLaunchAfterSwitch

// `busy` when a voice note is being recorded, which the app has already said
export type SwitchResult = 'switched' | 'nothing-there' | 'failed' | 'busy'

/**
 * Moves the app to a channel's updates and restarts on its newest, for trying a change before everyone has it. A
 * channel with nothing for this build leaves the app where it was. expo-updates keeps the choice across launches, and
 * launches only updates fetched from the channel it's on.
 */
export const switchToTestChannel = async (channel: string): Promise<SwitchResult> => {
  if (!canRestartNow()) return 'busy'

  const previous = testChannelOf()
  try {
    Updates.setUpdateRequestHeadersOverride(headersFor(channel))
    const check = await Updates.checkForUpdateAsync()
    // A rollback published to a test channel leaves nothing to test there
    if (!check.isAvailable) {
      Updates.setUpdateRequestHeadersOverride(headersFor(previous))
      return 'nothing-there'
    }

    await Updates.fetchUpdateAsync()
  } catch (error) {
    console.error('[UPDATES] Could not switch to a test channel', error)
    Updates.setUpdateRequestHeadersOverride(headersFor(previous))
    return 'failed'
  }

  await restartOnChannel()
  return 'switched'
}

/**
 * Takes the app back to its build's own updates and restarts on the newest it has, which offline is the newest it
 * already downloaded from there, or the code it was installed with.
 */
export const leaveTestChannel = async () => {
  if (!canRestartNow()) return

  Updates.setUpdateRequestHeadersOverride(null)
  try {
    const check = await Updates.checkForUpdateAsync()
    if (check.isAvailable || check.isRollBackToEmbedded) await Updates.fetchUpdateAsync()
  } catch (error) {
    console.warn('[UPDATES] Could not check for an update on leaving a test channel', error)
  }

  await restartOnChannel()
}
