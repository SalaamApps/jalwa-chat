import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import useRequest from '../components/useRequest.ts'
import formatTime from '../data/formatTime.ts'
import { useNavigation } from '../screens/NavigationContext.tsx'
import activityWordsOf, { type ActivityEvent } from './activityWordsOf.ts'
import ManagePage from './ManagePage.tsx'
import messageOf from './messageOf.ts'

// keep in sync with ACTIVITY_PAGE_SIZE in the backend
const EVENTS_PER_PAGE = 100

type Page = { events: ActivityEvent[] }

/**
 * The activity log for the workspace's admins: who invited, removed, suspended or changed whom, and when, newest first.
 * Older events load a page at a time.
 */
const ActivityPage = () => {
  const { workspace } = useNavigation()
  const path = `/workspaces/${workspace.id}/activity`
  const { data, error } = useRequest<Page>(path)
  const [older, setOlder] = useState<ActivityEvent[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const events = [...(data?.events ?? []), ...older]
  const canLoadMore = hasMore && (data?.events.length ?? 0) === EVENTS_PER_PAGE

  const handleShowOlder = async () => {
    const lastId = events.at(-1)?.id
    if (!lastId) return

    setLoading(true)
    try {
      const page = await request<Page>(`${path}?beforeId=${lastId}`)
      setOlder((current) => [...current, ...page.events])
      setHasMore(page.events.length === EVENTS_PER_PAGE)
    } catch (caught) {
      toast.error(messageOf(caught))
    } finally {
      setLoading(false)
    }
  }

  return (
    <ManagePage title='Activity' description='Who changed what in the workspace and to its people, newest first.'>
      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!data && !error && <Skeleton className='h-40' />}
      {data && events.length === 0 && <p className='text-muted-foreground'>Nothing has happened yet.</p>}
      {events.length > 0 && (
        <ol className='flex flex-col divide-y rounded-lg border'>
          {events.map((event) => (
            <li key={event.id} className='flex items-baseline gap-4 px-4 py-2.5 text-sm'>
              <span className='min-w-0 flex-1'>{activityWordsOf(event)}</span>
              <time className='shrink-0 text-muted-foreground' dateTime={event.created_at}>
                {formatTime(event.created_at)}
              </time>
            </li>
          ))}
        </ol>
      )}
      {canLoadMore && (
        <div>
          <Button variant='outline' disabled={loading} onClick={() => void handleShowOlder()}>
            Show older
          </Button>
        </div>
      )}
    </ManagePage>
  )
}

export default ActivityPage
