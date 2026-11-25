import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Image } from 'expo-image'
import { useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import MediaViewer from '../attachments/MediaViewer.tsx'
import { isMedia, openFile } from '../attachments/MessageAttachments.tsx'
import { formatDuration, formatSize } from '../attachments/pickedFiles.ts'
import useFileSource from '../attachments/useFileSource.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Icon from '../components/Icon.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'
import { useVoicePlayerActions } from '../voice/VoicePlayerContext.tsx'
import VoiceNoteView from '../voice/VoiceNoteView.tsx'

type Tab = 'media' | 'files' | 'voice'

type Props = {
  attachments: AttachmentRow[]
  // Who sent the message a file is on, for a voice note's mini player
  authorNameOf: (messageId: string) => string
  onBack: () => void
}

const COLUMNS = 3
const GAP = 2

const Tile = ({ attachment, size, onPress }: { attachment: AttachmentRow; size: number; onPress: () => void }) => {
  const source = useFileSource(attachment.kind === AttachmentKind.image ? attachment.stored_file_id : null)
  const isVideo = attachment.kind === AttachmentKind.video
  return (
    <Pressable
      accessibilityRole='imagebutton'
      accessibilityLabel={isVideo ? 'Video' : 'Photo'}
      style={{ width: size, height: size }}
      onPress={onPress}
    >
      <Image
        style={StyleSheet.absoluteFill}
        source={source}
        placeholder={attachment.thumbhash ? { thumbhash: attachment.thumbhash } : null}
        placeholderContentFit='cover'
        contentFit='cover'
        recyclingKey={attachment.id}
      />
      {isVideo && attachment.duration_ms !== null && (
        <Text style={styles.duration}>{formatDuration(attachment.duration_ms)}</Text>
      )}
    </Pressable>
  )
}

/**
 * A room's photos and videos as a grid, its files and its voice notes, the newest first, as WhatsApp's media pages
 * are: from the attachments on this phone, so only what has synced shows.
 */
const RoomMedia = ({ attachments, authorNameOf, onBack }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { request } = useSession()
  const player = useVoicePlayerActions()
  const { width } = useWindowDimensions()
  const [tab, setTab] = useState<Tab>('media')
  const [opened, setOpened] = useState<number | null>(null)
  const newestFirst = [...attachments].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  const media = newestFirst.filter(isMedia)
  const files = newestFirst.filter((attachment) => attachment.kind === AttachmentKind.file)
  const voiceNotes = newestFirst.filter((attachment) => attachment.kind === AttachmentKind.audio)
  const tile = Math.floor((Math.min(width, 900) - GAP * (COLUMNS - 1)) / COLUMNS)
  const tabs: { tab: Tab; label: string }[] = [
    { tab: 'media', label: `Photos and videos ${media.length}` },
    { tab: 'files', label: `Files ${files.length}` },
    { tab: 'voice', label: `Voice notes ${voiceNotes.length}` },
  ]
  const shown = { media, files, voice: voiceNotes }[tab]

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.bar, { paddingTop: insets.top + 4, borderBottomColor: theme.line }]}>
        <Pressable
          testID='media-back'
          accessibilityRole='button'
          accessibilityLabel='Back'
          hitSlop={8}
          onPress={onBack}
        >
          <Icon name='chevron-back' size={28} color={theme.accent} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole='header'>
          Photos, files and voice notes
        </Text>
      </View>
      <View style={styles.tabs} accessibilityRole='tablist'>
        {tabs.map((each) => (
          <Chip
            key={each.tab}
            testID={`media-tab-${each.tab}`}
            label={each.label}
            isSelected={tab === each.tab}
            onPress={() => {
              setTab(each.tab)
            }}
          />
        ))}
      </View>
      <FlatList
        key={tab}
        data={shown}
        keyExtractor={(attachment) => attachment.id}
        numColumns={tab === 'media' ? COLUMNS : 1}
        columnWrapperStyle={tab === 'media' ? { gap: GAP } : undefined}
        contentContainerStyle={[{ paddingBottom: insets.bottom + 16 }, tab === 'media' ? { gap: GAP } : styles.rows]}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.textMuted }]}>
            {{ media: 'No photos or videos yet.', files: 'No files yet.', voice: 'No voice notes yet.' }[tab]}
          </Text>
        }
        renderItem={({ item, index }) => {
          if (tab === 'media') {
            return (
              <Tile
                attachment={item}
                size={tile}
                onPress={() => {
                  setOpened(index)
                }}
              />
            )
          }
          if (tab === 'voice') {
            return (
              <VoiceNoteView
                attachment={item}
                textColor={theme.text}
                mutedColor={theme.textMuted}
                accent={theme.accent}
                onPlay={() => {
                  player.play({ ...item, authorName: authorNameOf(item.message_id) })
                }}
              />
            )
          }
          return (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={`File: ${item.name}`}
              style={styles.file}
              onPress={() => void openFile(request, item)}
            >
              <Icon name='document' size={26} color={theme.accent} />
              <View style={styles.fileText}>
                <Text style={{ color: theme.text, fontSize: 16 }} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.size_bytes !== null && (
                  <Text style={{ color: theme.textMuted, fontSize: 13 }}>{formatSize(item.size_bytes)}</Text>
                )}
              </View>
            </Pressable>
          )
        }}
      />
      {opened !== null && (
        <MediaViewer
          media={media}
          startIndex={opened}
          onClose={() => {
            setOpened(null)
          }}
        />
      )}
    </View>
  )
}

export default RoomMedia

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
  title: { fontSize: 17, fontWeight: '600' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  rows: { paddingHorizontal: 16, gap: 14 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fileText: { flex: 1, minWidth: 0 },
  duration: { position: 'absolute', left: 6, bottom: 4, color: '#ffffff', fontSize: 12, fontWeight: '600' },
  empty: { textAlign: 'center', padding: 32, fontSize: 15 },
})
