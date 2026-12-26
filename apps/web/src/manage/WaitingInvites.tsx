import type { Invite } from '@jalwa/client/workspaceMembers'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx'
import formatTime from '../data/formatTime.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'

const ROLE_NAMES: Record<string, string> = { [WorkspaceRole.admin]: 'Admin', [WorkspaceRole.member]: 'Member' }

type Props = {
  invites: Invite[]
  onChanged: () => void
}

// Invites sent and not yet taken up, each with Withdraw
const WaitingInvites = ({ invites, onChanged }: Props) => {
  const confirm = useConfirm()

  const handleWithdraw = async (invite: Invite) => {
    const isConfirmed = await confirm({
      title: `Withdraw the invite to ${invite.email}?`,
      description: 'The link in their email stops working. You can invite them again later.',
      confirmLabel: 'Withdraw',
      isDestructive: true,
    })
    if (!isConfirmed) return
    try {
      await request(`/invites/${invite.id}`, { method: 'DELETE' })
    } catch (error) {
      toast.error('Couldn’t withdraw the invite', { description: messageOf(error) })
    } finally {
      onChanged()
    }
  }

  if (invites.length === 0) return null

  return (
    <section className='flex flex-col gap-3'>
      <h2 className='font-semibold'>Waiting invites · {invites.length}</h2>
      <div className='rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead className='max-md:hidden'>Role</TableHead>
              <TableHead className='max-md:hidden'>Sent</TableHead>
              <TableHead className='max-md:hidden'>Ends</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>Withdraw</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invites.map((invite) => (
              <TableRow key={invite.id}>
                <TableCell className='max-w-56 font-medium'>
                  <span className='block truncate'>{invite.email}</span>
                  <span className='block truncate font-normal text-muted-foreground md:hidden'>
                    {invite.role_name ?? ROLE_NAMES[invite.role] ?? invite.role}
                    {invite.member_expires_at && `, guest until ${formatTime(invite.member_expires_at)}`} · Ends{' '}
                    {formatTime(invite.expires_at)}
                  </span>
                </TableCell>
                <TableCell className='text-muted-foreground max-md:hidden'>
                  {invite.role_name ?? ROLE_NAMES[invite.role] ?? invite.role}
                  {invite.member_expires_at && `, guest until ${formatTime(invite.member_expires_at)}`}
                </TableCell>
                <TableCell className='max-md:hidden'>{formatTime(invite.created_at)}</TableCell>
                <TableCell className='max-md:hidden'>{formatTime(invite.expires_at)}</TableCell>
                <TableCell className='text-right'>
                  <Button variant='ghost' size='sm' onClick={() => void handleWithdraw(invite)}>
                    Withdraw
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

export default WaitingInvites
