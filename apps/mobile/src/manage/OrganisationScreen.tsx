import useActor from '@jalwa/hooks/useActor'
import can from '@jalwa/shared/permissions/can'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import AddBlockedWordsSheet from './AddBlockedWordsSheet.tsx'
import OrganisationNameSheet from './OrganisationNameSheet.tsx'
import { retentionOptionsOf } from '@jalwa/client/organisationSettings'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import SettingsView, { type SettingRow, type SettingSection } from '../components/SettingsView.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// As GET and PATCH /organisations/:id give it
type Organisation = { name: string; handle: string; archiveRetentionDays: number }

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

/**
 * The organisation's settings for its owners: its name and the handle managed accounts sign in with, its workspaces, how long the archive keeps what messages said, and the
 * words starred out of every message. Read over HTTP, as the blocked words never reach any device but an owner's, and only here.
 */
const OrganisationScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace, workspaces } = useWorkspace()
  const actor = useActor(session?.userId ?? '')
  const [organisation, setOrganisation] = useState<Organisation | null>(null)
  const [words, setWords] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isAdding, setAdding] = useState(false)
  const [isRenaming, setRenaming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const path = `/organisations/${workspace.organisationId}`

  // One change at a time: each sends a whole value, so two at once could undo each other
  const savingRef = useRef(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [read, list] = await Promise.all([
        request<{ organisation: Organisation }>(path),
        request<{ words: string[] }>(`${path}/blocked-words`),
      ])
      setOrganisation(read.organisation)
      setWords(list.words)
    } catch (caught) {
      setError(messageOf(caught))
    }
  }, [request, path])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  // Runs a change unless another is under way, and says whether it was saved
  const save = async (change: () => Promise<void>, onError: (message: string) => void) => {
    if (savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    try {
      await change()
      return true
    } catch (caught) {
      onError(messageOf(caught))
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const saveRetention = (days: number) =>
    save(async () => {
      setError(null)
      const saved = await request<{ organisation: Organisation }>(path, {
        method: 'PATCH',
        body: { archiveRetentionDays: days },
      })
      setOrganisation(saved.organisation)
    }, setError)

  // A shorter time removes what's older within the hour, for good, so it asks first
  const handleRetention = (days: number) => {
    if (!organisation || savingRef.current) return
    if (days >= organisation.archiveRetentionDays) {
      void saveRetention(days)
      return
    }
    const label = retentionOptionsOf(days).find((option) => option.value === String(days))?.label ?? `${days} days`
    Alert.alert(
      `Keep messages for ${label}?`,
      `Anything in the archive older than ${label} is removed within the hour, for good.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Keep for less', style: 'destructive', onPress: () => void saveRetention(days) },
      ],
    )
  }

  // The backend takes the whole list, so the change applies to the list as it is now, which another owner may have
  // changed since this screen read it, and shows what comes back: each word once, lower-cased, in order
  const changeWords = async (change: (current: string[]) => string[]) => {
    const current = await request<{ words: string[] }>(`${path}/blocked-words`)
    const saved = await request<{ words: string[] }>(`${path}/blocked-words`, {
      method: 'PUT',
      body: { words: change(current.words) },
    })
    setWords(saved.words)
  }

  const handleAdd = (added: string[]) => {
    setAddError(null)
    return save(() => changeWords((current) => [...current, ...added]), setAddError)
  }

  const handleRemove = (word: string) => {
    Alert.alert(`Stop blocking “${word}”?`, 'New messages with it won’t be starred out.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop blocking',
        style: 'destructive',
        onPress: () => {
          setError(null)
          void save(() => changeWords((current) => current.filter((each) => each !== word)), setError)
        },
      },
    ])
  }

  const organisationTarget = { type: 'organisation', organisationId: workspace.organisationId } as const
  const canRename = can(actor, 'workspace.manage', organisationTarget)
  const workspaceRows: SettingRow[] = [
    ...(can(actor, 'workspace.create', organisationTarget)
      ? [
          {
            type: 'link' as const,
            key: 'new-workspace',
            icon: 'add-circle-outline' as const,
            label: 'New workspace',
            onPress: () => {
              router.push('/manage/workspace')
            },
          },
        ]
      : []),
    ...workspaces
      .filter((each) => each.organisationId === workspace.organisationId)
      .map((each) => ({
        type: 'link' as const,
        key: `workspace-${each.id}`,
        label: each.name,
        onPress: canRename
          ? () => {
              router.push({ pathname: '/manage/workspace', params: { workspaceId: each.id } })
            }
          : undefined,
      })),
  ]

  const sections: SettingSection[] =
    organisation && words
      ? [
          ...(can(actor, 'organisation.edit', organisationTarget)
            ? [
                {
                  key: 'name',
                  title: 'Name and handle',
                  footer: 'Managed accounts sign in with their username and the handle.',
                  rows: [
                    {
                      type: 'link' as const,
                      key: 'organisation-name',
                      icon: 'business-outline' as const,
                      label: 'Name',
                      detail: organisation.name,
                      onPress: () => {
                        setRenaming(true)
                      },
                    },
                    {
                      type: 'link' as const,
                      key: 'organisation-handle',
                      icon: 'id-card-outline' as const,
                      label: 'Handle',
                      detail: organisation.handle,
                      onPress: () => {
                        setRenaming(true)
                      },
                    },
                  ],
                },
              ]
            : []),
          {
            key: 'workspaces',
            title: 'Workspaces',
            footer: 'Each has its own people and rooms. Owners run every one. Tap a workspace to rename it.',
            rows: workspaceRows,
          },
          {
            key: 'archive',
            title: 'Archive',
            footer:
              'Admins can read what messages said before they were edited or deleted, and their files, for this long. Then they’re gone for good.',
            rows: [
              {
                type: 'picker',
                key: 'retention',
                icon: 'archive-outline',
                label: 'Keep for',
                value: String(organisation.archiveRetentionDays),
                options: retentionOptionsOf(organisation.archiveRetentionDays),
                onChange: (value) => {
                  handleRetention(Number(value))
                },
              },
            ],
          },
          {
            key: 'blocked-words',
            title: 'Blocked words',
            footer: `Starred out of new messages and edits everywhere in ${organisation.name}, whoever sends them. Messages already sent stay as they are. Tap a word to stop blocking it.`,
            rows: [
              {
                type: 'link',
                key: 'add',
                icon: 'add-circle-outline',
                label: 'Block words',
                onPress: () => {
                  setAddError(null)
                  setAdding(true)
                },
              },
              ...words.map((word) => ({
                type: 'link' as const,
                key: `word-${word}`,
                label: word,
                onPress: () => {
                  handleRemove(word)
                },
              })),
            ],
          },
        ]
      : []

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='organisation-back' title='Organisation' onBack={router.back} />
      <ErrorText message={error} />
      {!organisation && error && (
        <View style={styles.retry}>
          <Button label='Try again' variant='plain' onPress={() => void load()} />
        </View>
      )}
      {organisation && (
        <SettingsView
          header={
            <View style={styles.header}>
              <Text testID='organisation-name' style={[styles.name, { color: theme.text }]}>
                {organisation.name}
              </Text>
            </View>
          }
          sections={sections}
        />
      )}
      {organisation && (
        <OrganisationNameSheet
          key={`${organisation.name}|${organisation.handle}`}
          path={path}
          organisation={organisation}
          visible={isRenaming}
          onClose={() => {
            setRenaming(false)
          }}
          onSaved={setOrganisation}
        />
      )}
      <AddBlockedWordsSheet
        visible={isAdding}
        busy={saving}
        error={addError}
        onAdd={handleAdd}
        onClose={() => {
          setAdding(false)
        }}
      />
    </View>
  )
}

export default OrganisationScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { alignItems: 'center', paddingVertical: 8 },
  name: { fontSize: 20, fontWeight: '700' },
  retry: { padding: 16 },
})
