import dismissWriteRejection from '@jalwa/client/writes/dismissWriteRejection'
import setHidden from '@jalwa/client/writes/setHidden'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useHiddenPeople from '@jalwa/hooks/useHiddenPeople'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferenceChange from '@jalwa/hooks/usePreferenceChange'
import usePreferences from '@jalwa/hooks/usePreferences'
import useRoomList from '@jalwa/hooks/useRoomList'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import { useRouter } from 'expo-router'
import { QUICK_REACTIONS_MAX } from '@jalwa/shared/limits'
import { useCallback, useEffect, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'

import { setWifiOnlyMedia, useWifiOnlyMedia } from './mediaDownloads.ts'
import { clearDownloads, downloadsSize } from '../attachments/files.ts'
import { formatSize } from '@jalwa/client/fileSizes'
import { useSession } from '../auth/SessionContext.tsx'
import EmojiPicker from '../components/EmojiPicker.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingSection } from '../components/SettingsView.tsx'
import Sheet from '../components/Sheet.tsx'
import { isMutedAt, mutedText } from '@jalwa/client/mutes'
import useRoomActions from '../rooms/useRoomActions.ts'
import { databaseSizeOf } from '../sync/accountDatabases.ts'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const useMutedRooms = (): SettingSection[] => {
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const actions = useRoomActions()
  const rooms = useRoomList({ userId: session?.userId ?? '', workspaceId: workspace.id })
  const now = new Date()
  const muted = rooms.data.filter((room) => isMutedAt(room, now))
  return [
    {
      key: 'muted',
      title: `In ${workspace.name}`,
      footer: muted.length > 0 ? 'Tap a room to unmute it.' : 'No rooms are muted.',
      rows: muted.map((room) => ({
        type: 'link',
        key: room.room_id,
        label: room.name,
        detail: `${mutedText(room.muted_until ?? '', now)}. Tap to unmute.`,
        onPress: () => {
          actions.muteUntil(room, null)
        },
      })),
    },
  ]
}

const useHiddenPeopleSections = (): SettingSection[] => {
  const db = useClientDatabase()
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const { hidden } = useHiddenPeople()
  const { nameOf } = usePeopleNames(workspace.id)
  return [
    {
      key: 'hidden',
      footer:
        hidden.length > 0
          ? 'Their messages are folded away and don’t notify you. Tap someone to show them again.'
          : 'You haven’t hidden anyone. Hide someone from their message’s menu.',
      rows: hidden.map((row) => ({
        type: 'link',
        key: row.id,
        label: nameOf(row.hidden_user_id),
        detail: 'Tap to show again',
        onPress: () => {
          Alert.alert(`Show ${nameOf(row.hidden_user_id)} again?`, 'Their messages show and notify you as before.', [
            { text: 'Keep hidden', style: 'cancel' },
            {
              text: 'Show again',
              onPress: () => {
                setHidden(db, {
                  userId: session?.userId ?? '',
                  hiddenUserId: row.hidden_user_id,
                  isHidden: false,
                }).catch((error: unknown) => {
                  console.error('[SETTINGS] Could not show them again', error)
                })
              },
            },
          ])
        },
      })),
    },
  ]
}

const useNotSaved = (): SettingSection[] => {
  const db = useClientDatabase()
  const { rejections } = useWriteRejections()
  return [
    {
      key: 'refused',
      footer:
        rejections.length > 0
          ? 'Changes this account made that weren’t saved, with why. Tap one to dismiss it.'
          : 'Everything you changed was saved.',
      rows: rejections.map((rejection) => ({
        type: 'link',
        key: rejection.id,
        label: rejection.reason,
        detail: new Date(rejection.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
        onPress: () => {
          dismissWriteRejection(db, rejection.id).catch((error: unknown) => {
            console.error('[SETTINGS] Could not dismiss it', error)
          })
        },
      })),
    },
  ]
}

const useStorage = (): SettingSection[] => {
  const { session } = useSession()
  const isWifiOnly = useWifiOnlyMedia()
  // Read after the page draws, as walking the downloads takes a moment, and again after clearing
  const [sizes, setSizes] = useState<{ database: number; downloads: number } | null>(null)
  const measure = useCallback(() => {
    setSizes({ database: databaseSizeOf(session?.userId ?? ''), downloads: downloadsSize() })
  }, [session?.userId])
  useEffect(() => {
    const frame = requestAnimationFrame(measure)
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [measure])
  return [
    {
      key: 'storage',
      footer:
        'Clearing removes files you opened, and the photos and videos kept to show, which download again when you next see them. Your messages stay on the phone so they work offline.',
      rows: [
        {
          type: 'link',
          key: 'database',
          icon: 'chatbubbles-outline',
          label: 'Your messages',
          detail: sizes ? formatSize(sizes.database) : '…',
        },
        {
          type: 'link',
          key: 'downloads',
          icon: 'download-outline',
          label: 'Downloaded files',
          detail: sizes ? formatSize(sizes.downloads) : '…',
        },
        {
          type: 'link',
          key: 'clear',
          icon: 'trash-outline',
          label: 'Clear downloads',
          destructive: true,
          onPress: () => {
            clearDownloads()
              .then(() => {
                measure()
              })
              .catch((error: unknown) => {
                console.error('[SETTINGS] Could not clear the downloads', error)
              })
          },
        },
      ],
    },
    {
      key: 'data',
      footer: 'On mobile data, photos and videos show blurred until you open them.',
      rows: [
        {
          type: 'toggle',
          key: 'wifi-only',
          icon: 'images-outline',
          label: 'Download photos and videos on Wi-Fi only',
          value: isWifiOnly,
          onChange: setWifiOnlyMedia,
        },
      ],
    },
  ]
}

const useQuickReactions = ({ onAdd }: { onAdd: () => void }): SettingSection[] => {
  const { session } = useSession()
  const { quickReactions } = usePreferences()
  const change = usePreferenceChange(session?.userId ?? '')
  return [
    {
      key: 'reactions',
      footer: 'They show first when you hold a message. Tap one to move it up, or remove it.',
      rows: [
        ...quickReactions.map((emoji, index) => ({
          type: 'link' as const,
          key: emoji,
          label: emoji,
          onPress: () => {
            Alert.alert(emoji, undefined, [
              ...(index > 0
                ? [
                    {
                      text: 'Move up',
                      onPress: () => {
                        const next = [...quickReactions]
                        next.splice(index - 1, 2, emoji, quickReactions[index - 1] ?? emoji)
                        change({ quickReactions: next })
                      },
                    },
                  ]
                : []),
              {
                text: 'Remove',
                style: 'destructive' as const,
                onPress: () => {
                  change({ quickReactions: quickReactions.filter((each) => each !== emoji) })
                },
              },
              { text: 'Cancel', style: 'cancel' as const },
            ])
          },
        })),
        ...(quickReactions.length < QUICK_REACTIONS_MAX
          ? [{ type: 'link' as const, key: 'add', icon: 'add' as const, label: 'Add a reaction', onPress: onAdd }]
          : []),
        {
          type: 'link' as const,
          key: 'reset',
          icon: 'arrow-undo-outline' as const,
          label: 'Use the usual ones',
          onPress: () => {
            change({ quickReactions: [] })
          },
        },
      ],
    },
  ]
}

const TITLES = {
  muted: 'Muted rooms',
  hidden: 'Hidden people',
  'not-sent': 'Changes not saved',
  storage: 'Storage',
  reactions: 'Quick reactions',
}

export type SettingsPageName = keyof typeof TITLES

export const isSettingsPage = (page: string): page is SettingsPageName => Object.hasOwn(TITLES, page)

const Sections = ({ page, onAddReaction }: { page: SettingsPageName; onAddReaction: () => void }) => {
  const sections = {
    muted: useMutedRooms,
    hidden: useHiddenPeopleSections,
    'not-sent': useNotSaved,
    storage: useStorage,
    reactions: () => useQuickReactions({ onAdd: onAddReaction }),
  }[page]()
  return <SettingsView sections={sections} />
}

/** One of the settings' own pages: muted rooms, hidden people, changes not saved, storage, or quick reactions. */
const SettingsPage = ({ page }: { page: SettingsPageName }) => {
  const theme = useTheme()
  const router = useRouter()
  const { session } = useSession()
  const { quickReactions } = usePreferences()
  const change = usePreferenceChange(session?.userId ?? '')
  const [isPicking, setPicking] = useState(false)
  return (
    <View style={[styles.screen, { backgroundColor: theme.surface }]}>
      <ScreenBar testID='settings-page-back' title={TITLES[page]} onBack={router.back} />
      {/* Keyed, as each page calls its own hooks */}
      <Sections
        key={page}
        page={page}
        onAddReaction={() => {
          setPicking(true)
        }}
      />
      <Sheet
        visible={isPicking}
        onClose={() => {
          setPicking(false)
        }}
      >
        <EmojiPicker
          height={360}
          onPick={(emoji) => {
            setPicking(false)
            if (!quickReactions.includes(emoji)) change({ quickReactions: [...quickReactions, emoji] })
          }}
        />
      </Sheet>
    </View>
  )
}

export default SettingsPage

const styles = StyleSheet.create({
  screen: { flex: 1 },
})
