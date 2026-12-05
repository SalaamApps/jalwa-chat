import { Asset, AssetField, type AssetMetadata, MediaType, Query, usePermissions } from 'expo-media-library'
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

export type RecentMedia = {
  id: string
  // What the grid draws: the library's own address
  previewUri: string
  isVideo: boolean
  name: string
  width: number | null
  height: number | null
  durationMs: number | null
}

const RECENT_COUNT = 60

/**
 * The newest photos and videos in the phone's library, for the attachment sheet, once the person allows it. Asks the
 * first time the sheet opens, unless told not to, as the camera's strip doesn't. `isLimited` is iOS's "selected photos" access, which the person can widen.
 */
const useRecentMedia = (isOpen: boolean, { mayAsk = true }: { mayAsk?: boolean } = {}) => {
  const [permission, requestPermission, getPermission] = usePermissions({ granularPermissions: ['photo', 'video'] })
  const [media, setMedia] = useState<RecentMedia[]>([])
  const [version, setVersion] = useState(0)
  const isGranted = Boolean(permission?.granted)
  const access = permission?.accessPrivileges

  // The hook reads the permission once, so a change in the phone's settings, or from the system's own prompt, would not
  // show until the room opened again. Read it again each time the sheet opens and each time the app comes back.
  useEffect(() => {
    if (!isOpen) return
    void getPermission()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission()
    })
    return () => {
      subscription.remove()
    }
  }, [isOpen, getPermission])

  // Once each time the sheet opens, as reading the permission again must not ask again
  const hasAskedRef = useRef(false)
  useEffect(() => {
    if (!isOpen) {
      hasAskedRef.current = false
      return
    }
    if (!mayAsk || hasAskedRef.current || !permission || permission.granted || !permission.canAskAgain) return
    hasAskedRef.current = true
    void requestPermission()
  }, [mayAsk, isOpen, permission, requestPermission])

  useEffect(() => {
    if (!isOpen || !isGranted) return
    let isCurrent = true
    const load = async () => {
      const rows: AssetMetadata[] = await new Query()
        .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
        .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
        .limit(RECENT_COUNT)
        .exeForMetadata()
      const found = await Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          // An iPhone's ids are already ph:// addresses, which load as thumbnails without exporting the original
          previewUri: row.id.includes('://') ? row.id : await new Asset(row.id).getUri(),
          isVideo: row.mediaType === MediaType.VIDEO,
          name: row.filename ?? (row.mediaType === MediaType.VIDEO ? 'video.mov' : 'photo.jpg'),
          width: row.width,
          height: row.height,
          // The library gives seconds
          durationMs: row.duration === null ? null : Math.round(row.duration * 1000),
        })),
      )
      if (isCurrent) setMedia(found)
    }
    load().catch((error: unknown) => {
      console.warn('[FILES] Could not read the photo library', error)
    })
    return () => {
      isCurrent = false
    }
  }, [isOpen, isGranted, access, version])

  return {
    media,
    permission,
    isLimited: permission?.accessPrivileges === 'limited',
    requestPermission,
    // After the person picks more photos to share with the app
    reload: () => {
      setVersion((current) => current + 1)
    },
  }
}

export default useRecentMedia
