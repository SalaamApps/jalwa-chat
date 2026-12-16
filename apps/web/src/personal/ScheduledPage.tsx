import { formatWhen } from '@jalwa/client/dateTime'
import { mentionablePeopleOf, pickedMentionsOf } from '@jalwa/client/mentionQuery'
import { toEditableText, toMessageContent } from '@jalwa/client/mentionText'
import type { ScheduledMessageRow } from '@jalwa/client/queries/selectScheduledMessages'
import deleteScheduledMessage from '@jalwa/client/writes/deleteScheduledMessage'
import updateScheduledMessage from '@jalwa/client/writes/updateScheduledMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import useScheduledMessages from '@jalwa/hooks/useScheduledMessages'
import { stripFormatting } from '@jalwa/shared/formatting'
import { Clock, MoreHorizontal } from 'lucide-react'
import { type SyntheticEvent, useState } from 'react'

import { useConfirm } from '../components/ConfirmContext.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty.tsx'
import { Textarea } from '../components/ui/textarea.tsx'
import useClock from '../components/useClock.ts'
import ScheduleDialog from '../room/ScheduleDialog.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import PersonalPage from './PersonalPage.tsx'

type Step = { kind: 'time' | 'text'; message: ScheduledMessageRow } | null

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[SCHEDULED] Could not ${what}`, error)
}

// The message's text to change, with "@Name" of someone in its room turned back into a mention on saving
const TextDialog = ({ message, onClose }: { message: ScheduledMessageRow; onClose: () => void }) => {
  const db = useClientDatabase()
  const { workspace } = useWorkspace()
  const { members } = useRoomAndMembers({ roomId: message.room_id, organisationId: workspace.organisation_id })
  const nameOf = (userId: string) => members.find((member) => member.user_id === userId)?.name ?? 'Someone'
  const [text, setText] = useState<string | null>(null)
  // The room's people come a moment after it opens, and names written before then would lose their mentions
  const shown = text ?? (members.length > 0 ? toEditableText(message.content, nameOf) : '')

  const handleSave = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!shown.trim()) return
    updateScheduledMessage(db, message.id, {
      content: toMessageContent(shown.trim(), mentionablePeopleOf(members, pickedMentionsOf(message.content, members))),
    }).catch(logFailure('change the message'))
    onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <form className='flex flex-col gap-4' onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle>Change the message</DialogTitle>
          </DialogHeader>
          <Textarea
            aria-label='Message'
            rows={5}
            disabled={members.length === 0}
            value={shown}
            onChange={(event) => {
              setText(event.target.value)
            }}
          />
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={!shown.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The person's messages waiting to be sent, the soonest first, in every room, as on the phone. Each can be sent now,
 * have its time or text changed, or be cancelled. The server posts each when it is due, so they go with the tab shut.
 */
const ScheduledPage = () => {
  const db = useClientDatabase()
  const confirm = useConfirm()
  const { workspace } = useWorkspace()
  const { nameOf } = usePeopleNames(workspace.id)
  const { scheduled, isLoading, error } = useScheduledMessages()
  const now = useClock(scheduled.map((message) => message.send_at))
  const [step, setStep] = useState<Step>(null)

  const handleCancel = async (message: ScheduledMessageRow) => {
    const isConfirmed = await confirm({
      title: 'Cancel this message?',
      description: 'It won’t be sent.',
      confirmLabel: 'Don’t send it',
      isDestructive: true,
    })
    if (!isConfirmed) return
    deleteScheduledMessage(db, message.id).catch(logFailure('cancel the message'))
  }

  return (
    <PersonalPage title='Scheduled' description='Messages waiting to send themselves, the soonest first.'>
      {error && <p className='text-sm text-destructive'>Your scheduled messages couldn’t be read.</p>}
      {!isLoading && !error && scheduled.length === 0 ? (
        <Empty className='border'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <Clock />
            </EmptyMedia>
            <EmptyTitle>Nothing waiting to send</EmptyTitle>
            <EmptyDescription>Choose Schedule message from a room’s + menu to send one later.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className='overflow-hidden rounded-lg border'>
          {scheduled.map((message) => {
            const text = stripFormatting(toEditableText(message.content, nameOf))
            return (
              <li key={message.id} className='group/row flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0'>
                <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  <span className='truncate text-xs font-medium text-primary'>
                    Sends {formatWhen(new Date(message.send_at), now)} ·{' '}
                    {message.room_name ?? 'A room no longer on this device'}
                  </span>
                  <span className='line-clamp-3 text-sm whitespace-pre-wrap'>{text}</span>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant='ghost' size='icon-sm' aria-label={`More for ${text}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align='end'>
                    <DropdownMenuItem
                      onSelect={() => {
                        updateScheduledMessage(db, message.id, { sendAt: new Date().toISOString() }).catch(
                          logFailure('send it now'),
                        )
                      }}
                    >
                      Send now
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setStep({ kind: 'time', message })
                      }}
                    >
                      Change the time
                    </DropdownMenuItem>
                    {message.room_name && (
                      <DropdownMenuItem
                        onSelect={() => {
                          setStep({ kind: 'text', message })
                        }}
                      >
                        Change the message
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant='destructive'
                      onSelect={() => {
                        void handleCancel(message)
                      }}
                    >
                      Don’t send it
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            )
          })}
        </ul>
      )}
      {step?.kind === 'time' && (
        <ScheduleDialog
          sendAt={step.message.send_at}
          onSchedule={(sendAt) => {
            updateScheduledMessage(db, step.message.id, { sendAt: sendAt.toISOString() }).catch(
              logFailure('change the time'),
            )
            setStep(null)
          }}
          onClose={() => {
            setStep(null)
          }}
        />
      )}
      {step?.kind === 'text' && (
        <TextDialog
          message={step.message}
          onClose={() => {
            setStep(null)
          }}
        />
      )}
    </PersonalPage>
  )
}

export default ScheduledPage
