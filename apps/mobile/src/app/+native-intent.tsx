import { getShareExtensionKey } from 'expo-share-intent'

/**
 * The links the system opens the app with. One from the share extension carries what was shared, which
 * `ShareIntentProvider` reads, so the app opens at its rooms and `ShareOpener` takes it from there.
 */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => {
  try {
    return path.includes(`dataUrl=${getShareExtensionKey()}`) ? '/' : path
  } catch {
    return '/'
  }
}
