import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { useEffect, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { API_URL, BUILD_ID } from '../settings.ts'

// A tab can stay open for weeks, so it asks now and then, and whenever it comes back into view
const CHECK_EVERY_MS = 10 * 60 * 1000 // 10 mins

type Staleness = 'fresh' | 'newer' | 'too-old'

/**
 * Whether this tab runs an old build: a newer one deployed since it opened, or one so old the backend no longer takes
 * its writes, which wait in the queue until a reload. A failed check changes nothing.
 */
const checkStaleness = async (): Promise<Staleness> => {
  try {
    const sync = await fetch(`${API_URL}/sync/version`, { cache: 'no-store' })
    const { minimumSchemaVersion } = (await sync.json()) as { minimumSchemaVersion: number }
    if (minimumSchemaVersion > CURRENT_UPLOAD_SCHEMA_VERSION) return 'too-old'
  } catch {
    // Offline, or the backend is restarting
  }

  try {
    // The dev server has no version.json, and answers with the page
    const version = await fetch('/version.json', { cache: 'no-store' })
    const { buildId } = (await version.json()) as { buildId: string }
    if (buildId !== BUILD_ID) return 'newer'
  } catch {
    // Not deployed, or offline
  }

  return 'fresh'
}

// Offers a reload once a newer build is out, and asks for one when the backend refuses this build's writes
const UpdateBanner = () => {
  const [staleness, setStaleness] = useState<Staleness>('fresh')

  useEffect(() => {
    const check = async () => {
      setStaleness(await checkStaleness())
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void check()
    }

    void check()
    const timer = setInterval(() => void check(), CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  if (staleness === 'fresh') return null

  return (
    <div
      role='status'
      className={`flex flex-wrap items-center justify-center gap-3 px-4 py-2 text-sm ${staleness === 'too-old' ? 'bg-warning-background text-warning' : 'bg-primary text-primary-foreground'}`}
    >
      <span>
        {staleness === 'too-old'
          ? 'This copy of Jalwa is too old to send messages. Reload to send what is waiting.'
          : 'A new version of Jalwa is ready.'}
      </span>
      <Button
        size='sm'
        variant={staleness === 'too-old' ? 'default' : 'secondary'}
        onClick={() => {
          location.reload()
        }}
      >
        Reload
      </Button>
    </div>
  )
}

export default UpdateBanner
