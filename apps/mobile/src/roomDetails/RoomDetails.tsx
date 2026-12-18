import { toEditableText } from '@jalwa/client/mentionText'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomRow } from '@jalwa/client/queries/selectRoom'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import { nextLabelIdsOf } from '@jalwa/client/workspaceMembers'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomPreference from '@jalwa/hooks/useRoomPreference'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import { stripFormatting } from '@jalwa/shared/formatting'
import { AttachmentKind } from '@jalwa/shared/messages'
import type { Action } from '@jalwa/shared/permissions/actions'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import RoomMedia from './RoomMedia.tsx'
import whyHereOf, { isRemovableAlone, type MemberSource } from '@jalwa/client/whyHereOf'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Button from '../components/Button.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import { formatDay, formatShortWhen, formatWhen } from '@jalwa/client/dateTime'
import roomMadeWordsOf from '@jalwa/client/roomMadeWordsOf'
import Icon from '../components/Icon.tsx'
import SettingsView, { type SettingRow, type SettingSection } from '../components/SettingsView.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import TextField from '../components/TextField.tsx'
import useBackButton from '../components/useBackButton.ts'
import LabelChips from '../rooms/LabelChips.tsx'
import { isMutedAt, MUTE_CHOICES, mutedText, NOTIFY_CHOICES } from '@jalwa/client/mutes'
import useRoomActions from '../rooms/useRoomActions.ts'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  room: RoomRow
  members: RoomMemberRow[]
  userId: string
  canInRoom: (action: Action) => boolean
  // Bringing in everyone with a label is a workspace admin's, as it changes who the label reaches
  canManageLabels: boolean
  // Those who send invites see the ones that will bring someone into the room
  canInvite: boolean
  // Those who manage the workspace's people open a member's page, with whether they get messages
  canSeeStatus: boolean
  extras: RoomExtras
  nameOf: (userId: string) => string
  // Who sent the message a file is on
  onBack: () => void
  // After leaving the room, which is no longer the person's to show
  onLeft: () => void
  // Closes the details and goes to a message in the room, such as a pinned one
  onJumpTo: (messageId: string) => void
}

type RoomInvite = { id: string; email: string; created_at: string }

type Step =
  | { kind: 'edit' }
  | { kind: 'add' }
  | { kind: 'label' }
  | { kind: 'pinned' }
  | { kind: 'tasks' }
  | { kind: 'delete-at' }
  | { kind: 'member'; member: RoomMemberRow }
  | null

// How long messages last before they go, as admins choose it; any other length shows as its hours
const AUTO_DELETE_CHOICES = [
  { hours: 0, label: 'Never' },
  { hours: 24, label: 'After a day' },
  { hours: 7 * 24, label: 'After a week' },
  { hours: 30 * 24, label: 'After 30 days' },
  { hours: 90 * 24, label: 'After 90 days' },
]

// The members listed before Show all
const MEMBERS_SHOWN = 50

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[ROOM] Could not ${what}`, error)
}

/**
 * A room's details, opened from its header: the person's own settings for it, its photos, files and voice notes,
 * pinned messages, open tasks, and its members. Admins also change who can post, forwarding, auto-delete, the day the room goes,
 * its labels and who is in it, with why each person is there. Refusals, such as removing someone who came with a
 * label, show the backend's reason.
 */
const RoomDetails = ({
  room,
  members,
  userId,
  canInRoom,
  canManageLabels,
  canInvite,
  canSeeStatus,
  extras,
  nameOf,
  onBack,
  onLeft,
  onJumpTo,
}: Props) => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const actions = useRoomActions()
  const { preference } = useRoomPreference({ userId, roomId: room.room_id })
  const { roomLabels, peopleLabels, groups } = useLabels({
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  })
  const { namesById } = usePeopleNames(workspace.id)
  const [page, setPage] = useState<'details' | 'media'>('details')
  const [step, setStep] = useState<Step>(null)
  const [sources, setSources] = useState<MemberSource[]>([])
  const [invites, setInvites] = useState<RoomInvite[]>([])
  const [history, setHistory] = useState(RoomHistory.full)
  // The member whose sheet is open, kept while it closes so its content doesn't vanish mid-animation
  const [member, setMember] = useState<RoomMemberRow | null>(null)
  // The room's labels as the admin last set them, as the room's own change only once the change syncs back
  const [labelIds, setLabelIds] = useState<string[] | null>(null)
  // People just added, gone from the list at once rather than when the room syncs, so a second tap adds nobody twice
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const [isAllMembersShown, setAllMembersShown] = useState(false)
  const [name, setName] = useState(room.name)
  const [description, setDescription] = useState(room.description ?? '')
  const now = new Date()
  const canManage = canInRoom('room.add_member')
  // A room that hides its members sends a member only its admins and themselves
  const isHiddenFromMe = Boolean(room.members_hidden) && !canManage
  let membersTitle = members.length === 1 ? '1 member' : `${members.length} members`
  if (isHiddenFromMe) membersTitle = 'Admins'
  let membersFooter: string | undefined
  if (canManage) membersFooter = 'People who came with a label leave only when the label is taken off the room.'
  if (isHiddenFromMe) membersFooter = 'Only the room’s admins see who else is in it.'
  // For the people who run the room
  const madeWords = canManage
    ? roomMadeWordsOf(
        room.created_at,
        room.created_by_user_id ? (namesById.get(room.created_by_user_id) ?? null) : null,
      )
    : null
  const roomLabelIds = labelIds ?? parseJsonColumn<string[]>(room.label_ids, [])
  const isSupport = room.kind === RoomKind.support
  const labelsById = new Map([...roomLabels, ...peopleLabels].map((label) => [label.id, label]))
  const labelNameOf = (labelId: string) => labelsById.get(labelId)?.name ?? 'a'

  // Android's back closes an open sheet, then the media, then the details
  useBackButton(
    useCallback(() => {
      if (step) setStep(null)
      else if (page === 'media') setPage('details')
      else onBack()
    }, [step, page, onBack]),
  )

  const loadSources = () => {
    if (!canManage) return
    request<{ sources: MemberSource[] }>(`/rooms/${room.room_id}/member-sources`)
      .then((result) => {
        setSources(result.sources)
      })
      .catch(logFailure('find why people are here'))
  }
  // Only admins who change who is in the room see why each person is there
  useEffect(loadSources, [canManage, request, room.room_id])

  useEffect(() => {
    if (!canInvite || isSupport) return
    request<{ invites: RoomInvite[] }>(`/rooms/${room.room_id}/invites`)
      .then((result) => {
        setInvites(result.invites)
      })
      .catch(logFailure('find the room’s invites'))
  }, [canInvite, isSupport, request, room.room_id])

  // A change to the room: the backend's refusal, such as for someone who came with a label, is said plainly
  const change = (
    what: string,
    path: string,
    init: { method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown },
    onDone?: () => void,
  ) => {
    request(path, init)
      .then(onDone)
      .catch((error: unknown) => {
        logFailure(what)(error)
        Alert.alert(`Couldn’t ${what}`, error instanceof Error ? error.message : 'Try again.')
      })
  }
  const patchRoom = (body: Record<string, unknown>) => {
    change('change the room', `/rooms/${room.room_id}`, { method: 'PATCH', body })
  }
  // A change to who is in the room, after which why each is there is read again
  const changeMembers = (what: string, path: string, init: Parameters<typeof change>[2]) => {
    change(what, path, init, loadSources)
  }

  if (page === 'media') {
    return (
      <RoomMedia
        attachments={[...extras.attachmentsByMessage.values()].flat()}
        nameOf={nameOf}
        onBack={() => {
          setPage('details')
        }}
      />
    )
  }

  const isMuted = preference ? isMutedAt(preference, now) : false
  // What the room list's actions need of a room, which they share with the long-press sheet
  const listRoom = { room_id: room.room_id, newest_seq: null, marked_unread: preference?.marked_unread ?? null }
  const attachments = [...extras.attachmentsByMessage.values()].flat()
  const muteValue = isMuted ? 'muted' : 'off'
  const media = attachments.filter((attachment) => attachment.kind !== AttachmentKind.audio).length
  const voiceNotes = attachments.length - media
  const autoDelete = room.auto_delete_hours ?? 0
  const autoDeleteChoices = AUTO_DELETE_CHOICES.some((choice) => choice.hours === autoDelete)
    ? AUTO_DELETE_CHOICES
    : [...AUTO_DELETE_CHOICES, { hours: autoDelete, label: `After ${autoDelete} hours` }]
  const sorted = [...members].sort(
    (a, b) =>
      Number(b.role === RoomRole.admin) - Number(a.role === RoomRole.admin) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  )
  // Thousands of rows are slow to draw and nobody reads them all, so the rest are a tap away
  const shownMembers = isAllMembersShown ? sorted : sorted.slice(0, MEMBERS_SHOWN)
  // Grouped once, as a big room has thousands of sources and members
  const sourcesByUser = Map.groupBy(sources, (source) => source.user_id)

  const sections: SettingSection[] = [
    ...(room.joined
      ? [
          {
            key: 'yours',
            title: 'Your settings',
            footer: 'Only you see these.',
            rows: [
              {
                type: 'picker',
                key: 'notify',
                icon: 'notifications-outline',
                label: 'Notify me about',
                value: preference?.notification_level ?? 'default',
                options: NOTIFY_CHOICES.map((choice) => ({ label: choice.label, value: choice.level ?? 'default' })),
                onChange: (value: string) => {
                  actions.setNotificationLevel(
                    listRoom,
                    Object.values(NotificationLevel).find((level: string) => level === value) ?? null,
                  )
                },
              },
              {
                type: 'picker',
                key: 'mute',
                icon: 'notifications-off-outline',
                label: 'Mute',
                value: muteValue,
                options: [
                  { label: isMuted ? mutedText(preference?.muted_until ?? '', now) : 'Off', value: muteValue },
                  // Off is already the choice when not muted
                  ...(isMuted ? [{ label: 'Unmute', value: 'off' }] : []),
                  ...MUTE_CHOICES.map((choice) => ({ label: choice.label, value: choice.key })),
                ],
                onChange: (value: string) => {
                  if (value === 'off' && isMuted) actions.muteUntil(listRoom, null)
                  const choice = MUTE_CHOICES.find((each) => each.key === value)
                  if (choice) actions.muteUntil(listRoom, choice.until())
                },
              },
              {
                type: 'toggle',
                key: 'pin',
                icon: 'pin-outline',
                label: 'Pin to the top of my list',
                value: Boolean(preference?.pinned),
                onChange: (value: boolean) => {
                  actions.setPinned(listRoom, value)
                },
              },
              {
                type: 'toggle',
                key: 'hide',
                icon: 'eye-off-outline',
                label: 'Hide from my list',
                value: Boolean(preference?.hidden),
                onChange: (value: boolean) => {
                  actions.setHidden(listRoom, value)
                },
              },
            ] satisfies SettingRow[],
          },
        ]
      : []),
    {
      key: 'in-room',
      title: 'In this room',
      rows: [
        {
          type: 'link',
          key: 'media',
          icon: 'images-outline',
          label: 'Photos, files and voice notes',
          detail: media + voiceNotes > 0 ? `${media + voiceNotes} on this phone` : 'None yet',
          onPress: () => {
            setPage('media')
          },
        },
        {
          type: 'link',
          key: 'pinned',
          icon: 'pin-outline',
          label: 'Pinned messages',
          detail: extras.pinned.length > 0 ? `${extras.pinned.length} pinned` : 'None',
          onPress:
            extras.pinned.length > 0
              ? () => {
                  setStep({ kind: 'pinned' })
                }
              : undefined,
        },
        {
          type: 'link',
          key: 'tasks',
          icon: 'checkbox-outline',
          label: 'Open tasks',
          detail: extras.openTasks.length > 0 ? `${extras.openTasks.length} open` : 'None',
          onPress:
            extras.openTasks.length > 0
              ? () => {
                  setStep({ kind: 'tasks' })
                }
              : undefined,
        },
      ],
    },
    ...(canInRoom('room.edit')
      ? [
          {
            key: 'room',
            title: 'Room',
            rows: [
              {
                type: 'link',
                key: 'edit',
                icon: 'create-outline',
                label: 'Name and description',
                detail: room.name,
                onPress: () => {
                  setName(room.name)
                  setDescription(room.description ?? '')
                  setStep({ kind: 'edit' })
                },
              },
              {
                type: 'picker',
                key: 'post',
                icon: 'megaphone-outline',
                label: 'Who can post',
                value: room.post_permission,
                options: [
                  { label: 'Everyone in it', value: RoomPostPermission.everyone },
                  { label: 'Room admins only', value: RoomPostPermission.admins },
                ],
                onChange: (value: string) => {
                  patchRoom({ postPermission: value })
                },
              },
              ...(room.post_permission === RoomPostPermission.admins
                ? [
                    {
                      type: 'toggle' as const,
                      key: 'hide-members',
                      icon: 'eye-off-outline' as const,
                      label: 'Hide members from each other',
                      value: Boolean(room.members_hidden),
                      onChange: (value: boolean) => {
                        patchRoom({ membersHidden: value })
                      },
                    },
                  ]
                : []),
              {
                type: 'toggle',
                key: 'forward',
                icon: 'arrow-redo-outline',
                label: 'Allow forwarding',
                value: Boolean(room.allow_forwarding),
                onChange: (value: boolean) => {
                  patchRoom({ allowForwarding: value })
                },
              },
              // A support room keeps its messages, and lasts as long as the person it's with
              ...(isSupport
                ? []
                : [
                    {
                      type: 'picker' as const,
                      key: 'auto-delete',
                      icon: 'timer-outline' as const,
                      label: 'Delete messages',
                      value: String(autoDelete),
                      options: autoDeleteChoices.map((choice) => ({
                        label: choice.label,
                        value: String(choice.hours),
                      })),
                      onChange: (value: string) => {
                        patchRoom({ autoDeleteHours: Number(value) || null })
                      },
                    },
                  ]),
              ...(canInRoom('room.delete') && !isSupport
                ? [
                    {
                      type: 'link' as const,
                      key: 'delete-at',
                      icon: 'calendar-outline' as const,
                      label: 'Delete the room on a day',
                      detail: room.delete_at ? `Goes ${formatWhen(new Date(room.delete_at), now)}` : 'Never',
                      onPress: () => {
                        setStep({ kind: 'delete-at' })
                      },
                    },
                  ]
                : []),
            ] satisfies SettingRow[],
            footer: 'Deleting messages after a time turns forwarding off.',
          },
        ]
      : []),
    ...(canInRoom('room.label') && roomLabels.length > 0
      ? [
          {
            key: 'labels',
            title: 'Labels',
            footer: 'Room labels sort everyone’s room list into groups.',
            rows: roomLabels.map((label): SettingRow => ({
              type: 'toggle',
              key: `label-${label.id}`,
              label: label.name,
              value: roomLabelIds.includes(label.id),
              onChange: (value: boolean) => {
                // Another from a group that takes one replaces the one it had
                const next = nextLabelIdsOf(
                  roomLabelIds,
                  { labelId: label.id, isOn: value },
                  { labels: roomLabels, groups },
                )
                setLabelIds(next)
                change('change the labels', `/rooms/${room.room_id}/labels`, {
                  method: 'PUT',
                  body: { labelIds: next },
                })
              },
            })),
          },
        ]
      : []),
    {
      key: 'members',
      title: membersTitle,
      footer: membersFooter,
      rows: [
        ...(canManage
          ? [
              {
                type: 'link' as const,
                key: 'add',
                icon: 'person-add-outline' as const,
                label: 'Add people',
                onPress: () => {
                  setStep({ kind: 'add' })
                },
              },
              ...(canManageLabels && !isSupport && peopleLabels.length > 0
                ? [
                    {
                      type: 'link' as const,
                      key: 'add-label',
                      icon: 'pricetags-outline' as const,
                      label: 'Bring in everyone with a label',
                      onPress: () => {
                        setStep({ kind: 'label' })
                      },
                    },
                  ]
                : []),
            ]
          : []),
        ...shownMembers.map((each): SettingRow => ({
          type: 'link',
          key: `member-${each.user_id}`,
          label: each.user_id === userId ? `${each.name ?? 'You'} (you)` : (each.name ?? 'Someone'),
          detail:
            [
              each.title,
              each.role === RoomRole.admin ? 'Room admin' : null,
              whyHereOf(sourcesByUser.get(each.user_id) ?? [], each.user_id, { labelNameOf, nameOf }),
              each.has_signed_in ? null : 'Never signed in',
            ]
              .filter(Boolean)
              .join(' · ') || undefined,
          onPress:
            (canSeeStatus || canInRoom('room.set_admin') || canInRoom('room.remove_member')) && each.user_id !== userId
              ? () => {
                  setMember(each)
                  setStep({ kind: 'member', member: each })
                }
              : undefined,
        })),
        ...(shownMembers.length < sorted.length
          ? [
              {
                type: 'link' as const,
                key: 'all-members',
                label: `Show all ${sorted.length}`,
                onPress: () => {
                  setAllMembersShown(true)
                },
              },
            ]
          : []),
      ],
    },
    ...(invites.length > 0
      ? [
          {
            key: 'invites',
            title: 'Invited, not joined yet',
            footer: 'They join once they accept. Withdraw an invite from People.',
            rows: invites.map((invite): SettingRow => ({
              type: 'link',
              key: `invite-${invite.id}`,
              label: invite.email,
              detail: `Invited ${formatDay(new Date(invite.created_at))}`,
            })),
          },
        ]
      : []),
    ...(room.joined && canInRoom('room.leave')
      ? [
          {
            key: 'leave',
            rows: [
              {
                type: 'link' as const,
                key: 'leave',
                icon: 'exit-outline' as const,
                label: 'Leave room',
                destructive: true,
                onPress: () => {
                  Alert.alert(`Leave ${room.name}?`, 'You won’t see its messages any more.', [
                    { text: 'Stay', style: 'cancel' },
                    {
                      text: 'Leave',
                      style: 'destructive',
                      onPress: () => {
                        change('leave the room', `/rooms/${room.room_id}/leave`, { method: 'POST' }, onLeft)
                      },
                    },
                  ])
                },
              },
            ],
          },
        ]
      : []),
  ]

  const memberIds = new Set(members.map((member) => member.user_id))
  const others = [...namesById]
    .filter(([id]) => !memberIds.has(id) && !added.has(id))
    .sort(([, a], [, b]) => a.localeCompare(b))
  const shown = member
  // Removing is refused for someone who came with a label, the workspace or a link, so it isn't offered
  const canRemoveShown = shown !== null && canInRoom('room.remove_member') && isRemovableAlone(sources, shown.user_id)
  const historySwitch = (
    <View style={styles.history}>
      <Text style={[styles.historyText, { color: theme.text }]}>They see messages from before they joined</Text>
      <Switch
        accessibilityLabel='They see messages from before they joined'
        value={history === RoomHistory.full}
        trackColor={{ true: theme.accent }}
        onValueChange={(value) => {
          setHistory(value ? RoomHistory.full : RoomHistory.fromJoining)
        }}
      />
    </View>
  )

  return (
    <View style={[styles.screen, { backgroundColor: theme.surface }]}>
      <View
        style={[
          styles.bar,
          { paddingTop: insets.top + 4, borderBottomColor: theme.line, backgroundColor: theme.background },
        ]}
      >
        <Pressable
          testID='details-back'
          accessibilityRole='button'
          accessibilityLabel='Back'
          hitSlop={8}
          onPress={onBack}
        >
          <Icon name='chevron-back' size={28} color={theme.accent} />
        </Pressable>
        <Text style={[styles.barTitle, { color: theme.text }]} accessibilityRole='header'>
          Room details
        </Text>
      </View>
      <SettingsView
        sections={sections}
        header={
          <View style={styles.header}>
            <Avatar name={room.name} size={72} />
            <Text testID='details-name' style={[styles.name, { color: theme.text }]}>
              {room.name}
            </Text>
            {room.description ? (
              <Text style={{ color: theme.textMuted, textAlign: 'center' }}>{room.description}</Text>
            ) : null}
            <LabelChips labels={roomLabelIds.flatMap((labelId) => labelsById.get(labelId) ?? [])} max={4} />
            {madeWords && (
              <Text testID='details-made' style={{ color: theme.textMuted, fontSize: 13 }}>
                {madeWords}
              </Text>
            )}
          </View>
        }
      />

      <Sheet
        visible={step?.kind === 'edit'}
        onClose={() => {
          setStep(null)
        }}
      >
        <TextField testID='details-name-field' label='Name' value={name} onChangeText={setName} />
        <TextField label='Description' value={description} multiline onChangeText={setDescription} />
        <Button
          testID='details-save'
          label='Save'
          disabled={!name.trim()}
          onPress={() => {
            patchRoom({ name: name.trim(), description: description.trim() || null })
            setStep(null)
          }}
        />
      </Sheet>

      <Sheet
        visible={step?.kind === 'pinned'}
        onClose={() => {
          setStep(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Pinned messages</Text>
        {extras.pinned.map((pinned) => (
          <SheetAction
            key={pinned.id}
            icon='pin-outline'
            label={stripFormatting(toEditableText(pinned.content, nameOf)).trim() || 'A message'}
            onPress={() => {
              setStep(null)
              onJumpTo(pinned.id)
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={step?.kind === 'tasks'}
        onClose={() => {
          setStep(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Open tasks</Text>
        <ScrollView style={styles.list}>
          {extras.openTasks.map((task) => (
            <SheetAction
              key={task.id}
              testID={`details-task-${task.id}`}
              icon={task.needs_hand_in ? 'document-attach-outline' : 'checkbox-outline'}
              label={[
                stripFormatting(toEditableText(task.content ?? '', nameOf)).trim() || 'A task',
                task.due_at && `Due ${formatShortWhen(new Date(task.due_at), new Date())}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => {
                setStep(null)
                onJumpTo(task.message_id)
              }}
            />
          ))}
        </ScrollView>
      </Sheet>

      <Sheet
        visible={step?.kind === 'add'}
        onClose={() => {
          setStep(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Add people</Text>
        {historySwitch}
        <ScrollView style={styles.list}>
          {others.map(([personId, personName]) => (
            <SheetAction
              key={personId}
              testID={`details-add-${personName}`}
              icon='person-add-outline'
              label={personName}
              onPress={() => {
                setAdded((before) => new Set([...before, personId]))
                changeMembers('add them', `/rooms/${room.room_id}/members`, {
                  method: 'POST',
                  body: { userIds: [personId], history },
                })
              }}
            />
          ))}
          {others.length === 0 && (
            <Text style={{ color: theme.textMuted }}>Everyone this phone knows is in the room.</Text>
          )}
        </ScrollView>
      </Sheet>

      <Sheet
        visible={step?.kind === 'label'}
        onClose={() => {
          setStep(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Bring in everyone with a label</Text>
        {historySwitch}
        {peopleLabels.map((label) => {
          const isIn = sources.some((source) => source.label_id === label.id)
          return (
            <SheetAction
              key={label.id}
              icon={isIn ? 'close-circle' : 'pricetags-outline'}
              label={isIn ? `Stop bringing in ${label.name}` : label.name}
              destructive={isIn}
              onPress={() => {
                setStep(null)
                if (isIn) {
                  changeMembers('take the label off', `/rooms/${room.room_id}/person-labels/${label.id}`, {
                    method: 'DELETE',
                  })
                } else {
                  changeMembers('bring them in', `/rooms/${room.room_id}/person-labels`, {
                    method: 'POST',
                    body: { labelId: label.id, history },
                  })
                }
              }}
            />
          )
        })}
      </Sheet>

      <Sheet
        visible={step?.kind === 'member'}
        onClose={() => {
          setStep(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>{shown?.name ?? ''}</Text>
        {shown && canSeeStatus && (
          <SheetAction
            testID='details-member-status'
            icon='id-card-outline'
            label='See their status'
            onPress={() => {
              setStep(null)
              afterSheetCloses(() => {
                router.push({ pathname: '/manage/person/[userId]', params: { userId: shown.user_id } })
              })
            }}
          />
        )}
        {shown && canInRoom('room.set_admin') && (
          <SheetAction
            testID='details-member-admin'
            icon='people-outline'
            label={shown.role === RoomRole.admin ? 'Stop being a room admin' : 'Make room admin'}
            onPress={() => {
              setStep(null)
              changeMembers('change their role', `/rooms/${room.room_id}/admins/${shown.user_id}`, {
                method: shown.role === RoomRole.admin ? 'DELETE' : 'PUT',
              })
            }}
          />
        )}
        {shown && canRemoveShown && (
          <SheetAction
            testID='details-member-remove'
            icon='person-remove-outline'
            label='Remove from the room'
            destructive
            onPress={() => {
              setStep(null)
              afterSheetCloses(() => {
                const remove = (isQuiet: boolean) => {
                  changeMembers(
                    'remove them',
                    `/rooms/${room.room_id}/members/${shown.user_id}${isQuiet ? '?quiet=true' : ''}`,
                    { method: 'DELETE' },
                  )
                }
                Alert.alert(
                  `Remove ${shown.name ?? 'them'}?`,
                  'They won’t see the room any more, unless they run the workspace. Without trace, the lines saying they joined go from the room too, though what they wrote stays.',
                  [
                    { text: 'Keep them', style: 'cancel' },
                    {
                      text: 'Remove without trace',
                      style: 'destructive',
                      onPress: () => {
                        remove(true)
                      },
                    },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: () => {
                        remove(false)
                      },
                    },
                  ],
                )
              })
            }}
          />
        )}
      </Sheet>

      <DateTimeSheet
        visible={step?.kind === 'delete-at'}
        title='Delete the room'
        verb='Delete it'
        initial={room.delete_at && new Date(room.delete_at) > now ? new Date(room.delete_at) : undefined}
        onPick={(time) => {
          patchRoom({ deleteAt: time.toISOString() })
          setStep(null)
        }}
        onClose={() => {
          setStep(null)
        }}
        footer={
          room.delete_at ? (
            <SheetAction
              icon='close-circle'
              label='Don’t delete it'
              onPress={() => {
                patchRoom({ deleteAt: null })
                setStep(null)
              }}
            />
          ) : undefined
        }
      />
    </View>
  )
}

export default RoomDetails

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  barTitle: { fontSize: 17, fontWeight: '600' },
  header: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  name: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '700', paddingVertical: 6 },
  history: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  historyText: { flex: 1, fontSize: 15 },
  list: { maxHeight: 420 },
})
