type RunningCode = {
  version: string | undefined
  isEnabled: boolean
  isEmbeddedLaunch: boolean
  updateId: string | null
}

// Enough of the update's id for support to tell updates apart
const UPDATE_ID_SHOWN_LENGTH = 6

/**
 * The app's version, and the update it runs if any, for the bottom of Settings, so support can tell what someone has.
 * Such as "Jalwa 1.0.0 (3f9a2c)", or "Jalwa 1.0.0" on the code it was installed with.
 */
const aboutThisVersion = ({ version, isEnabled, isEmbeddedLaunch, updateId }: RunningCode): string => {
  const versionText = `Jalwa ${version ?? 'version unknown'}`
  if (!isEnabled || isEmbeddedLaunch || !updateId) return versionText

  return `${versionText} (${updateId.slice(-UPDATE_ID_SHOWN_LENGTH).toLowerCase()})`
}

export default aboutThisVersion
