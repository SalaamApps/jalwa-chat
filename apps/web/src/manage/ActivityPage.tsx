import activityWordsOf, { ACTIVITY_PAGE_SIZE, type ActivityEvent } from '@jalwa/client/activityWordsOf'

import { Button } from '../components/ui/button.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import formatTime from '../data/formatTime.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import ManagePage from './ManagePage.tsx'
import useOlderPages from './useOlderPages.ts'

/**
 * The activity log for the workspace's admins: who invited, removed, suspended or changed whom, and when, newest first.
 * Older events load a page at a time.
 */
const ActivityPage = () => {
  const { workspace } = useWorkspace()
  const { items, error, loading, canShowOlder, showOlder } = useOlderPages<ActivityEvent>({
    path: `/workspaces/${workspace.id}/activity`,
    field: 'events',
    pageSize: ACTIVITY_PAGE_SIZE,
  })

  return (
    <ManagePage title='Activity' description='Who changed what in the workspace and to its people, newest first.'>
      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!items && !error && <Skeleton className='h-40' />}
      {items?.length === 0 && <p className='text-muted-foreground'>Nothing has happened yet.</p>}
      {items && items.length > 0 && (
        <ol className='flex flex-col divide-y rounded-lg border'>
          {items.map((event) => (
            <li key={event.id} className='flex items-baseline gap-4 px-4 py-2.5 text-sm'>
              <span className='min-w-0 flex-1'>{activityWordsOf(event)}</span>
              <time className='shrink-0 text-muted-foreground' dateTime={event.created_at}>
                {formatTime(event.created_at)}
              </time>
            </li>
          ))}
        </ol>
      )}
      {canShowOlder && (
        <div>
          <Button variant='outline' disabled={loading} onClick={() => void showOlder()}>
            Show older
          </Button>
        </div>
      )}
    </ManagePage>
  )
}

export default ActivityPage
