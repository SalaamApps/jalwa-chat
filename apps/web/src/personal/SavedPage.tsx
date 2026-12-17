import {
  daysFrom,
  formatClock,
  formatShortWhen,
  formatWhen,
  inAnHour,
  nextMondayMorning,
  tomorrowMorning,
} from '@jalwa/client/dateTime'
import formatListTime from '@jalwa/client/formatListTime'
import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import reminderItemsOf from '@jalwa/client/reminderItemsOf'
import savedTextOf, { isGone } from '@jalwa/client/savedTextOf'
import saveMessage from '@jalwa/client/writes/saveMessage'
import setReminder from '@jalwa/client/writes/setReminder'
import setSavedMessageDone from '@jalwa/client/writes/setSavedMessageDone'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import { useNavigate } from '@tanstack/react-router'
import { cn } from 'cn'
import { Bookmark, Check, MoreHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'

import offerUndo from '../components/offerUndo.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.tsx'
import useClock from '../components/useClock.ts'
import RemindDialog from '../room/RemindDialog.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import ListRow, { toneOf } from './ListRow.tsx'
import PersonalPage from './PersonalPage.tsx'

type Mode = 'reminder' | 'saved'

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[SAVED] Could not ${what}`, error)
}

/**
 * Saved messages from every workspace, as the phone's Reminders and Saved tabs have them: those with a reminder by day,
 * the soonest first and done ones last, to tick off or snooze; and the rest, the latest saved first or the oldest as
 * the person chose in Settings, with a chip for
 * each room. A row opens the message where it was sent.
 */
const SavedPage = () => {
  const db = useClientDatabase()
  const navigate = useNavigate()
  const { me, workspace } = useWorkspace()
  const userId = me.user.id
  const { nameOf } = usePeopleNames(workspace.id)
  const { savedSort } = usePreferences()
  const { saved, isLoading, error } = useSavedMessages({ sort: savedSort })
  const now = useClock(useMemo(() => saved.map((row) => (row.completed_at ? null : row.remind_at)), [saved]))
  const [roomFilter, setRoomFilter] = useState<string | null>(null)
  const [reminding, setReminding] = useState<SavedMessageRow | null>(null)
  const reminderItems = reminderItemsOf(saved, now)
  const plain = saved.filter((row) => !row.remind_at)
  const rooms = [...new Map(plain.flatMap((row) => (row.room_name ? [[row.room_id, row.room_name]] : [])))].toSorted(
    ([, a], [, b]) => a.localeCompare(b),
  )
  // A room's chip stays only while something from it is saved
  const shownRoom = rooms.some(([roomId]) => roomId === roomFilter) ? roomFilter : null
  const shownPlain = plain.filter((row) => !shownRoom || row.room_id === shownRoom)
  const workspaceNameOf = (workspaceId: string) =>
    me.workspaces.find((each) => each.id === workspaceId)?.name ?? 'Another workspace'

  const handleOpen = (row: SavedMessageRow) => {
    void navigate({
      to: '/w/$workspaceId/rooms/$roomId',
      params: { workspaceId: row.workspace_id ?? workspace.id, roomId: row.room_id },
      search: { message: isGone(row) ? undefined : row.message_id },
    })
  }
  // The time is taken at the click, as the page may have been open for hours
  const handleSnooze = (row: SavedMessageRow, timeAfter: (from: Date) => Date) => {
    setReminder(db, row.id, timeAfter(new Date()).toISOString()).catch(logFailure('snooze it'))
  }

  const renderRow = (row: SavedMessageRow, mode: Mode) => {
    const remindAt = row.remind_at ? new Date(row.remind_at) : null
    const isDone = Boolean(row.completed_at)
    let from = ''
    if (row.workspace_id && row.workspace_id !== workspace.id) from = ` · ${workspaceNameOf(row.workspace_id)}`
    else if (row.author_user_id) from = ` · ${row.author_user_id === userId ? 'You' : nameOf(row.author_user_id)}`
    let when = formatListTime(new Date(row.saved_at), now)
    let status = remindAt && `Reminder ${formatWhen(remindAt, now)}${isDone ? ' · Done' : ''}`
    if (mode === 'reminder' && remindAt) {
      // Today's and later days' reminders sit under their day's heading, so they need only the time
      when = !isDone && daysFrom(now, remindAt) >= 0 ? formatClock(remindAt) : formatShortWhen(remindAt, now)
      status = null
    }
    const text = savedTextOf(row, nameOf)

    return (
      <ListRow
        key={row.id}
        meta={row.room_name ? `${row.room_name}${from}` : 'A room no longer on this device'}
        when={when}
        tone={toneOf(mode === 'reminder' && !isDone, remindAt, now)}
        text={text}
        status={status}
        isDone={mode === 'reminder' && isDone}
        leading={
          mode === 'reminder' && (
            <button
              type='button'
              role='checkbox'
              aria-checked={isDone}
              aria-label={`Done: ${text}`}
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                isDone ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50',
              )}
              onClick={() => {
                setSavedMessageDone(db, row.id, !isDone).catch(logFailure('mark it done'))
                if (isDone) return
                offerUndo('Marked done.', () => {
                  setSavedMessageDone(db, row.id, false).catch(logFailure('undo done'))
                })
              }}
            >
              {isDone && <Check className='size-3' strokeWidth={3} />}
            </button>
          )
        }
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={`More for ${text}`}
                className='opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                onSelect={() => {
                  setReminding(row)
                }}
              >
                {remindAt ? 'Change the reminder' : 'Add a reminder'}
              </DropdownMenuItem>
              {mode === 'reminder' && !isDone && (
                <>
                  <DropdownMenuItem
                    onSelect={() => {
                      handleSnooze(row, inAnHour)
                    }}
                  >
                    Remind me in an hour
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      handleSnooze(row, tomorrowMorning)
                    }}
                  >
                    Remind me tomorrow
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      handleSnooze(row, nextMondayMorning)
                    }}
                  >
                    Remind me next week
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant='destructive'
                onSelect={() => {
                  unsaveMessage(db, { messageId: row.message_id, userId }).catch(logFailure('unsave it'))
                  offerUndo('Unsaved.', () => {
                    saveMessage(db, {
                      messageId: row.message_id,
                      roomId: row.room_id,
                      userId,
                      remindAt: row.remind_at,
                      savedAt: row.saved_at,
                      completedAt: row.completed_at,
                    }).catch(logFailure('save it again'))
                  })
                }}
              >
                Unsave
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        onOpen={
          row.room_name
            ? () => {
                handleOpen(row)
              }
            : null
        }
      />
    )
  }

  const nothing = (title: string, description: string) => (
    <Empty className='border'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <Bookmark />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )

  return (
    <PersonalPage title='Saved' description='Messages you saved, from every workspace, with any reminder you set.'>
      {error && <p className='text-sm text-destructive'>Your saved messages couldn’t be read.</p>}
      <Tabs defaultValue='reminders' className='gap-4'>
        <TabsList>
          <TabsTrigger value='reminders'>Reminders</TabsTrigger>
          <TabsTrigger value='saved'>Saved</TabsTrigger>
        </TabsList>
        <TabsContent value='reminders'>
          {!isLoading && reminderItems.length === 0 ? (
            nothing('No reminders', 'Choose Remind me from a message’s menu, and it shows here at its time.')
          ) : (
            <ul className='overflow-hidden rounded-lg border'>
              {reminderItems.map((item) =>
                item.type === 'header' ? (
                  <li key={item.key} className='border-b bg-muted/50 px-3 py-1.5 text-xs font-semibold'>
                    {item.title}
                  </li>
                ) : (
                  renderRow(item.saved, 'reminder')
                ),
              )}
            </ul>
          )}
        </TabsContent>
        <TabsContent value='saved' className='flex flex-col gap-3'>
          {rooms.length > 1 && (
            <div role='group' aria-label='Rooms' className='flex flex-wrap gap-1.5'>
              {[[null, 'All'] as const, ...rooms].map(([roomId, name]) => (
                <Button
                  key={roomId ?? 'all'}
                  variant={shownRoom === roomId ? 'default' : 'outline'}
                  size='sm'
                  aria-pressed={shownRoom === roomId}
                  className='h-7 rounded-full'
                  onClick={() => {
                    setRoomFilter(roomId)
                  }}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}
          {!isLoading && plain.length === 0 ? (
            nothing('Nothing saved', 'Choose Save from a message’s menu, and it shows here.')
          ) : (
            <ul className='overflow-hidden rounded-lg border'>{shownPlain.map((row) => renderRow(row, 'saved'))}</ul>
          )}
        </TabsContent>
      </Tabs>
      {reminding && (
        <RemindDialog
          messageId={reminding.message_id}
          roomId={reminding.room_id}
          userId={userId}
          remindAt={reminding.remind_at}
          onClose={() => {
            setReminding(null)
          }}
        />
      )}
    </PersonalPage>
  )
}

export default SavedPage
