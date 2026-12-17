import { ROOM_SORT_CHOICES, SAVED_SORT_CHOICES, sortChoiceOf, TASK_SORT_CHOICES } from '@jalwa/client/listSortChoices'
import { isMutedAt, mutedText } from '@jalwa/client/mutes'
import dismissWriteRejection from '@jalwa/client/writes/dismissWriteRejection'
import setHidden from '@jalwa/client/writes/setHidden'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useHiddenPeople from '@jalwa/hooks/useHiddenPeople'
import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferenceChange from '@jalwa/hooks/usePreferenceChange'
import usePreferences from '@jalwa/hooks/usePreferences'
import useRoomList from '@jalwa/hooks/useRoomList'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowDownUp,
  BellOff,
  Clock,
  EyeOff,
  Info,
  LogOut,
  Mail,
  MailOpen,
  Moon,
  Bell,
  AlarmClock,
  Smile,
  SlidersHorizontal,
  Trash2,
  User,
  MonitorOff,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import { DetailsPicker, DetailsRow, DetailsSection } from '../components/DetailsRows.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import messageOf from '../components/messageOf.ts'
import PersonalPage from '../personal/PersonalPage.tsx'
import useRoomActions from '../rooms/useRoomActions.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import SignOutDialog from '../shell/SignOutDialog.tsx'
import useSignOut from '../shell/useSignOut.ts'
import DeleteAccountDialog from './DeleteAccountDialog.tsx'
import EmailDialog from './EmailDialog.tsx'
import ProfileDialog from './ProfileDialog.tsx'
import QuickReactionsDialog from './QuickReactionsDialog.tsx'
import hourChoicesOf from './hourChoicesOf.ts'
import SettingsListDialog from './SettingsListDialog.tsx'

type Dialog = 'profile' | 'email' | 'digest-email' | 'reactions' | 'muted' | 'hidden' | 'not-saved' | 'delete' | null

const LEVEL_CHOICES = [
  { value: NotificationLevel.all, label: 'Every message' },
  { value: NotificationLevel.mentions, label: 'Mentions only' },
  { value: NotificationLevel.none, label: 'Nothing' },
]
const DIGEST_CHOICES = [
  { value: DigestFrequency.off, label: 'Off' },
  { value: DigestFrequency.daily, label: 'Daily' },
]
const DEFAULT_GROUPING = 'default'

const isLevel = (value: string): value is NotificationLevel =>
  Object.values(NotificationLevel).some((level: string) => level === value)
const isDigest = (value: string): value is DigestFrequency =>
  Object.values(DigestFrequency).some((frequency: string) => frequency === value)
const countOf = (count: number) => (count > 0 ? String(count) : 'None')

/**
 * Settings, in the phone's order: you, how you're told about messages, your messages and the people you hid, and your
 * account. Preferences sync to the person's other devices. The web sends no notifications, so those rows set what
 * the phone and email do. A managed account's organisation sets its name and email, and it can't delete itself.
 */
const SettingsPage = () => {
  const db = useClientDatabase()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { me, workspace } = useWorkspace()
  const userId = me.user.id
  const { preferences, quickReactions, groupingGroupIds, roomSort, savedSort, taskSort } = usePreferences()
  const change = usePreferenceChange(userId)
  const { groups } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })
  const { data: rooms } = useRoomList({ userId, workspaceId: workspace.id })
  const roomActions = useRoomActions(userId)
  const { hidden } = useHiddenPeople()
  const { nameOf } = usePeopleNames(workspace.id)
  const { rejections } = useWriteRejections()
  const { isManaged, isLoading: isLoadingManaged } = useIsManagedAccount(userId)
  const signOutHere = useSignOut()
  const [dialog, setDialog] = useState<Dialog>(null)
  const now = new Date()
  const isOwnAccount = !isManaged && !isLoadingManaged
  const name = me.user.preferred_name ?? me.user.name ?? 'You'
  const roomGroups = groups.filter((group) => group.applies_to === LabelAppliesTo.rooms && !group.archived_at)
  const quietStart = preferences?.quiet_hours_start ?? null
  const quietEnd = preferences?.quiet_hours_end ?? null
  const muted = rooms.filter((room) => isMutedAt(room, now))
  // One archived since it was chosen falls back to the default
  const grouping = roomGroups.some((group) => group.id === groupingGroupIds[0])
    ? (groupingGroupIds[0] ?? DEFAULT_GROUPING)
    : DEFAULT_GROUPING
  const close = () => {
    setDialog(null)
  }

  const handleSignOutOthers = async () => {
    const isConfirmed = await confirm({
      title: 'Sign out everywhere else?',
      description: 'Your phones and other computers sign out. This browser stays signed in.',
      confirmLabel: 'Sign out',
      isDestructive: true,
    })
    if (!isConfirmed) return
    try {
      await request('/auth/sign-out-others', { method: 'POST' })
      toast.success('Signed out everywhere else')
    } catch (error) {
      toast.error('Couldn’t sign out everywhere else', { description: messageOf(error) })
    }
  }
  return (
    <PersonalPage title='Settings' description='Your profile, notifications and account.'>
      <div className='flex items-center gap-3'>
        <InitialsAvatar name={name} className='size-12 text-base' />
        <div className='flex min-w-0 flex-col'>
          <span data-testid='settings-name' className='truncate font-semibold'>
            {name}
          </span>
          {me.user.email && <span className='truncate text-sm text-muted-foreground'>{me.user.email}</span>}
        </div>
      </div>

      <DetailsSection
        title='You'
        footer={
          isManaged
            ? 'Your organisation manages this account, so it sets your name and title, and you sign in with your username. An email here only gets the email of unread messages.'
            : undefined
        }
      >
        <DetailsRow
          icon={User}
          label='Profile'
          detail={[me.user.name, me.user.title].filter(Boolean).join(' · ') || 'Add your name'}
          onClick={
            isOwnAccount
              ? () => {
                  setDialog('profile')
                }
              : undefined
          }
        />
        {isManaged && (
          <DetailsRow
            icon={Mail}
            label='Email for unread messages'
            detail={me.user.digest_email ?? 'None'}
            onClick={() => {
              setDialog('digest-email')
            }}
          />
        )}
        {isOwnAccount && (
          <DetailsRow
            icon={Mail}
            label='Email'
            detail={me.user.email ?? 'None'}
            onClick={() => {
              setDialog('email')
            }}
          />
        )}
      </DetailsSection>

      <DetailsSection
        title='Notifications'
        footer='For the phone app and email: this browser shows unread messages in its tab’s title instead. Quiet hours hold back pushes, except reminders. These sync to your other devices.'
      >
        <DetailsRow
          icon={Bell}
          label='Notify me about'
          control={
            <DetailsPicker
              label='Notify me about'
              value={preferences?.default_notification_level ?? NotificationLevel.all}
              options={LEVEL_CHOICES}
              onChange={(value) => {
                if (isLevel(value)) change({ defaultNotificationLevel: value })
              }}
            />
          }
        />
        <DetailsRow
          icon={Moon}
          label='Quiet from'
          control={
            <DetailsPicker
              label='Quiet from'
              value={quietStart ?? 'off'}
              options={[{ value: 'off', label: 'Off' }, ...hourChoicesOf(quietStart)]}
              onChange={(value) => {
                // Quiet hours take a start and an end together
                if (value === 'off') change({ quietHoursStart: null, quietHoursEnd: null })
                else change({ quietHoursStart: value, quietHoursEnd: quietEnd ?? '07:00' })
              }}
            />
          }
        />
        {quietStart && (
          <DetailsRow
            icon={AlarmClock}
            label='Until'
            control={
              <DetailsPicker
                label='Quiet until'
                value={quietEnd ?? '07:00'}
                options={hourChoicesOf(quietEnd)}
                onChange={(value) => {
                  change({ quietHoursEnd: value })
                }}
              />
            }
          />
        )}
        <DetailsRow
          icon={MailOpen}
          label='Email of unread messages'
          control={
            <DetailsPicker
              label='Email of unread messages'
              value={preferences?.digest ?? DigestFrequency.off}
              options={DIGEST_CHOICES}
              onChange={(value) => {
                if (isDigest(value)) change({ digest: value })
              }}
            />
          }
        />
        <DetailsRow
          icon={BellOff}
          label='Muted rooms'
          detail={countOf(muted.length)}
          onClick={() => {
            setDialog('muted')
          }}
        />
      </DetailsSection>

      <DetailsSection title='Messages'>
        <DetailsRow
          icon={Clock}
          label='Scheduled messages'
          onClick={() => {
            void navigate({ to: '/w/$workspaceId/scheduled', params: { workspaceId: workspace.id } })
          }}
        />
        <DetailsRow
          icon={Smile}
          label='Quick reactions'
          detail={quickReactions.join(' ')}
          onClick={() => {
            setDialog('reactions')
          }}
        />
        {roomGroups.length > 0 && (
          <DetailsRow
            icon={SlidersHorizontal}
            label='Group rooms by'
            control={
              <DetailsPicker
                label='Group rooms by'
                value={grouping}
                options={[
                  { value: DEFAULT_GROUPING, label: 'The workspace’s default' },
                  ...roomGroups.map((group) => ({ value: group.id, label: group.name })),
                ]}
                onChange={(value) => {
                  change({ groupingGroupIds: value === DEFAULT_GROUPING ? [] : [value] })
                }}
              />
            }
          />
        )}
        <DetailsRow
          icon={ArrowDownUp}
          label='Sort rooms'
          control={
            <DetailsPicker
              label='Sort rooms'
              value={roomSort}
              options={[...ROOM_SORT_CHOICES]}
              onChange={(value) => {
                const roomSort = sortChoiceOf(ROOM_SORT_CHOICES, value)
                if (roomSort) change({ roomSort })
              }}
            />
          }
        />
        <DetailsRow
          icon={ArrowDownUp}
          label='Sort saved messages'
          control={
            <DetailsPicker
              label='Sort saved messages'
              value={savedSort}
              options={[...SAVED_SORT_CHOICES]}
              onChange={(value) => {
                const savedSort = sortChoiceOf(SAVED_SORT_CHOICES, value)
                if (savedSort) change({ savedSort })
              }}
            />
          }
        />
        <DetailsRow
          icon={ArrowDownUp}
          label='Sort tasks'
          control={
            <DetailsPicker
              label='Sort tasks'
              value={taskSort}
              options={[...TASK_SORT_CHOICES]}
              onChange={(value) => {
                const taskSort = sortChoiceOf(TASK_SORT_CHOICES, value)
                if (taskSort) change({ taskSort })
              }}
            />
          }
        />
        <DetailsRow
          icon={EyeOff}
          label='Hidden people'
          detail={countOf(hidden.length)}
          onClick={() => {
            setDialog('hidden')
          }}
        />
        {rejections.length > 0 && (
          <DetailsRow
            icon={Info}
            label='Changes not saved'
            detail={rejections.length === 1 ? '1 refused' : `${rejections.length} refused`}
            onClick={() => {
              setDialog('not-saved')
            }}
          />
        )}
      </DetailsSection>

      <DetailsSection title='Account'>
        <DetailsRow icon={LogOut} label='Sign out' onClick={() => void signOutHere.requestSignOut()} />
        <DetailsRow icon={MonitorOff} label='Sign out on other devices' onClick={() => void handleSignOutOthers()} />
        {isOwnAccount && (
          <DetailsRow
            icon={Trash2}
            label='Delete your account'
            isDestructive
            onClick={() => {
              setDialog('delete')
            }}
          />
        )}
      </DetailsSection>

      <SignOutDialog {...signOutHere} />
      {dialog === 'profile' && <ProfileDialog onClose={close} />}
      {dialog === 'email' && <EmailDialog onClose={close} />}
      {dialog === 'digest-email' && <EmailDialog purpose='digest' onClose={close} />}
      {dialog === 'delete' && <DeleteAccountDialog onClose={close} />}
      {dialog === 'reactions' && <QuickReactionsDialog userId={userId} onClose={close} />}
      {dialog === 'muted' && (
        <SettingsListDialog
          title='Muted rooms'
          description={`Rooms in ${workspace.name} that don’t notify you.`}
          empty='No rooms are muted. Mute one from its details.'
          rows={muted.map((room) => ({
            key: room.room_id,
            label: room.name,
            detail: mutedText(room.muted_until ?? '', now),
            actionLabel: 'Unmute',
            onAction: () => {
              roomActions.muteUntil(room, null)
            },
          }))}
          onClose={close}
        />
      )}
      {dialog === 'hidden' && (
        <SettingsListDialog
          title='Hidden people'
          description='Their messages are folded away and don’t notify you.'
          empty='You haven’t hidden anyone. Hide someone from their message’s menu.'
          rows={hidden.map((row) => ({
            key: row.id,
            label: nameOf(row.hidden_user_id),
            actionLabel: 'Show again',
            onAction: () => {
              setHidden(db, { userId, hiddenUserId: row.hidden_user_id, isHidden: false }).catch((error: unknown) => {
                console.error('[SETTINGS] Could not show them again', error)
              })
            },
          }))}
          onClose={close}
        />
      )}
      {dialog === 'not-saved' && (
        <SettingsListDialog
          title='Changes not saved'
          description='Changes this account made that weren’t saved, with why.'
          empty='Everything you changed was saved.'
          rows={rejections.map((rejection) => ({
            key: rejection.id,
            label: rejection.reason,
            detail: new Date(rejection.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
            actionLabel: 'Dismiss',
            onAction: () => {
              dismissWriteRejection(db, rejection.id).catch((error: unknown) => {
                console.error('[SETTINGS] Could not dismiss it', error)
              })
            },
          }))}
          onClose={close}
        />
      )}
    </PersonalPage>
  )
}

export default SettingsPage
