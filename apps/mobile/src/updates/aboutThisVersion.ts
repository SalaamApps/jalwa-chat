type RunningCode = {
  version: string | undefined
  isEnabled: boolean
  isEmbeddedLaunch: boolean
  updateId: string | null
  createdAt: Date | null
}

/** The app's version and the update it runs, for the bottom of Settings, so support can tell what someone has. */
const aboutThisVersion = ({ version, isEnabled, isEmbeddedLaunch, updateId, createdAt }: RunningCode): string => {
  const versionLine = `Jalwa ${version ?? 'version unknown'}`
  if (!isEnabled) return versionLine
  if (isEmbeddedLaunch || !updateId) return `${versionLine}\nNo update installed yet`

  const day = createdAt?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${versionLine}\nUpdate ${updateId.slice(0, 8).toLowerCase()}${day ? ` of ${day}` : ''}`
}

export default aboutThisVersion
