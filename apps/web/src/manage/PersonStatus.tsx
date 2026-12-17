import { isBehind, type MemberDevices, type StatusCheck, statusChecklistOf } from '@jalwa/client/memberDevices'
import { DevicePlatform } from '@jalwa/shared/devices'
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'

import useRequest from '../components/useRequest.ts'
import formatTime from '../data/formatTime.ts'

const PLATFORM_NAMES = { [DevicePlatform.ios]: 'iPhone', [DevicePlatform.android]: 'Android' } satisfies Record<
  DevicePlatform,
  string
>

const TONE_ICONS = { good: CircleCheck, warning: CircleAlert, bad: CircleX } satisfies Record<
  StatusCheck['tone'],
  unknown
>
const TONE_CLASSES = {
  good: 'text-success',
  warning: 'text-warning',
  bad: 'text-destructive',
} satisfies Record<StatusCheck['tone'], string>

type Props = {
  workspaceId: string
  userId: string
  hasEmail: boolean
}

// Whether someone will get messages, as a checklist, and each phone they are signed in on
const PersonStatus = ({ workspaceId, userId, hasEmail }: Props) => {
  const { data, error } = useRequest<MemberDevices>(`/workspaces/${workspaceId}/members/${userId}/devices`)

  if (error) return <p className='text-sm text-destructive'>{error}</p>
  if (!data) return null

  return (
    <div className='flex flex-col gap-4'>
      <ul className='flex flex-col gap-2' aria-label='Checks'>
        {statusChecklistOf(data, { hasEmail }).map((check) => {
          const Icon = TONE_ICONS[check.tone]
          return (
            <li key={check.label} className='flex items-start gap-2'>
              <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${TONE_CLASSES[check.tone]}`} />
              <span>
                {check.label}
                <span className='block text-sm text-muted-foreground'>{check.detail}</span>
              </span>
            </li>
          )
        })}
      </ul>
      {data.devices.length > 0 && (
        <table className='w-full text-sm'>
          <caption className='sr-only'>Phones</caption>
          <thead className='text-left text-muted-foreground'>
            <tr>
              <th className='py-1 font-normal'>Phone</th>
              <th className='py-1 font-normal'>Version</th>
              <th className='py-1 font-normal'>Notifications</th>
              <th className='py-1 font-normal'>Last opened</th>
            </tr>
          </thead>
          <tbody>
            {data.devices.map((device) => (
              <tr key={device.id} className='border-t'>
                <td className='py-1.5'>{PLATFORM_NAMES[device.platform]}</td>
                <td className='py-1.5'>
                  {device.app_version}
                  {isBehind(device, data.newestVersions) && <span className='text-warning'> · older</span>}
                </td>
                <td className='py-1.5'>{device.notifications_allowed && device.has_push_token ? 'On' : 'Off'}</td>
                <td className='py-1.5'>{formatTime(device.last_seen_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default PersonStatus
