import { Link } from '@tanstack/react-router'

import { Badge } from '../components/ui/badge.tsx'
import { Skeleton } from '../components/ui/skeleton.tsx'
import useRequest from '../components/useRequest.ts'
import formatTime from '../data/formatTime.ts'
import { useNavigation } from '../screens/NavigationContext.tsx'
import ManagePage from './ManagePage.tsx'

// keep in sync with listContentReports in the backend
type Report = {
  id: string
  workspace_id: string
  room_id: string
  message_id: string
  room_name: string
  workspace_name: string
  reporter_name: string | null
  reported_name: string | null
  content: string
  note: string | null
  created_at: string
}

/**
 * Reports about messages from the people who run a workspace, for owners, newest first, with what each message said
 * when it was reported. Reports about anyone else go to the workspace's admins, in their support inbox.
 */
const ReportsPage = () => {
  const { workspace } = useNavigation()
  const { data, error } = useRequest<{ reports: Report[] }>(`/organisations/${workspace.organisation_id}/reports`)

  return (
    <ManagePage
      title='Reported messages'
      description='Messages from admins that someone reported. Reports about anyone else go to the admins’ support inbox.'
    >
      {error && <p className='text-sm text-destructive'>{error}</p>}
      {!data && !error && <Skeleton className='h-40' />}
      {data?.reports.length === 0 && <p className='text-muted-foreground'>Nothing reported.</p>}
      {data && data.reports.length > 0 && (
        <ol className='flex flex-col divide-y rounded-lg border'>
          {data.reports.map((report) => (
            <li key={report.id} className='flex flex-col gap-1.5 px-4 py-3'>
              <div className='flex flex-wrap items-center gap-x-2 gap-y-1 text-sm'>
                <span>
                  <span className='font-medium'>{report.reporter_name ?? 'Someone'}</span> reported{' '}
                  <span className='font-medium'>{report.reported_name ?? 'a deleted account'}</span> in{' '}
                  {report.room_name}
                </span>
                {report.workspace_id !== workspace.id && <Badge variant='secondary'>{report.workspace_name}</Badge>}
                <time className='ml-auto text-muted-foreground' dateTime={report.created_at}>
                  {formatTime(report.created_at)}
                </time>
              </div>
              <p className='whitespace-pre-wrap'>{report.content}</p>
              {report.note && <p className='text-sm text-muted-foreground'>Their note: {report.note}</p>}
              <Link
                to='/w/$workspaceId/rooms/$roomId'
                params={{ workspaceId: report.workspace_id, roomId: report.room_id }}
                search={{ message: report.message_id }}
                className='self-start text-sm underline'
              >
                Open the message
              </Link>
            </li>
          ))}
        </ol>
      )}
    </ManagePage>
  )
}

export default ReportsPage
