type RunningCode = {
  version: string | undefined
  isEnabled: boolean
  isEmbeddedLaunch: boolean
  updateId: string | null
  testChannel: string | null
}

// Enough of the update's id for support to tell updates apart
const UPDATE_ID_SHOWN_LENGTH = 6

/**
 * The app's version, and the update it runs if any, for the bottom of Settings, so support can tell what someone has.
 * Such as "Jalwa 1.0.0 (3f9a2c)", "Jalwa 1.0.0 (3f9a2c, feature-x)" on a test channel, or "Jalwa 1.0.0" on the code it
 * was installed with.
 */
const aboutThisVersion = ({ version, isEnabled, isEmbeddedLaunch, updateId, testChannel }: RunningCode): string => {
  const versionText = `Jalwa ${version ?? 'version unknown'}`
  if (!isEnabled || isEmbeddedLaunch || !updateId) return versionText

  const update = updateId.slice(-UPDATE_ID_SHOWN_LENGTH).toLowerCase()
  return `${versionText} (${testChannel ? `${update}, ${testChannel}` : update})`
}

export default aboutThisVersion
