import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Image } from 'expo-image'
import { useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native'

import albumLayoutOf, { type AlbumTile, nearestTileOf } from './albumLayoutOf.ts'
import { downloadFile } from './files.ts'
import { formatDuration, formatSize } from '@jalwa/client/fileSizes'
import useFileSource, { fileUrlOf } from './useFileSource.ts'
import { type SignedInRequest, useSession } from '../auth/SessionContext.tsx'
import Icon from '../components/Icon.tsx'
import VoiceNoteView from '../voice/VoiceNoteView.tsx'

export const isMedia = (attachment: Pick<AttachmentRow, 'kind'>) =>
  attachment.kind === AttachmentKind.image || attachment.kind === AttachmentKind.video

type Props = {
  attachments: AttachmentRow[]
  // On the person's own message the bubble is the accent, so file rows draw in its text colour
  textColor: string
  mutedColor: string
  accent: string
  onOpenMedia: (index: number) => void
  // Its voice notes reply to the person, who hasn't played them yet
  isUnheard?: boolean
  onPlayVoice: (attachment: AttachmentRow) => void
}

const MediaTile = ({
  attachment,
  tile,
  count,
  more,
}: {
  attachment: AttachmentRow
  tile: AlbumTile
  count: number
  more: number
}) => {
  const source = useFileSource(attachment.kind === AttachmentKind.image ? attachment.stored_file_id : null)
  const isVideo = attachment.kind === AttachmentKind.video
  const what = isVideo ? 'Video' : 'Photo'

  return (
    <View
      testID={`album-tile-${tile.index}`}
      accessibilityLabel={`${what} ${tile.index + 1} of ${count}${isVideo && attachment.duration_ms ? `, ${formatDuration(attachment.duration_ms)}` : ''}${more > 0 ? `, and ${more} more` : ''}`}
      style={[styles.tile, { left: tile.left, top: tile.top, width: tile.width, height: tile.height }]}
    >
      <Image
        style={StyleSheet.absoluteFill}
        source={source}
        placeholder={attachment.thumbhash ? { thumbhash: attachment.thumbhash } : null}
        placeholderContentFit='cover'
        contentFit='cover'
        transition={150}
        recyclingKey={attachment.id}
      />
      {isVideo && (
        <View style={styles.videoBadge}>
          <Icon name='play' size={14} color='#ffffff' />
          {attachment.duration_ms !== null && (
            <Text style={styles.badgeText}>{formatDuration(attachment.duration_ms)}</Text>
          )}
        </View>
      )}
      {more > 0 && (
        <View style={styles.more}>
          <Text style={styles.moreText}>+{more}</Text>
        </View>
      )}
    </View>
  )
}

/** Downloads a file once, then shows it in the system's preview, which can share or save it. */
export const openFile = async (request: SignedInRequest, attachment: AttachmentRow) => {
  try {
    const url = await fileUrlOf(request, attachment.stored_file_id)
    const file = await downloadFile(attachment.stored_file_id, attachment.name, url)
    await file.preview({ title: attachment.name, mimeType: attachment.content_type ?? undefined })
  } catch (error) {
    console.warn('[FILES] Could not open the file', error)
    Alert.alert("Couldn't open the file", 'Check your connection and try again.')
  }
}

const FileRow = ({
  attachment,
  textColor,
  mutedColor,
  accent,
}: { attachment: AttachmentRow } & Omit<Props, 'attachments' | 'onOpenMedia' | 'onPlayVoice'>) => {
  const { request } = useSession()
  const [isOpening, setOpening] = useState(false)
  const size = attachment.size_bytes === null ? '' : formatSize(attachment.size_bytes)

  const handleOpen = async () => {
    setOpening(true)
    await openFile(request, attachment)
    setOpening(false)
  }

  return (
    <Pressable
      testID={`file-${attachment.name}`}
      accessibilityRole='button'
      accessibilityLabel={`File: ${attachment.name}${size ? `, ${size}` : ''}`}
      accessibilityHint='Opens it'
      style={styles.file}
      onPress={() => void handleOpen()}
    >
      <View style={[styles.fileIcon, { backgroundColor: `${accent}22` }]}>
        {isOpening ? <ActivityIndicator color={accent} /> : <Icon name='document' size={22} color={accent} />}
      </View>
      <View style={styles.fileText}>
        <Text style={[styles.fileName, { color: textColor }]} numberOfLines={2}>
          {attachment.name}
        </Text>
        {size !== '' && <Text style={{ color: mutedColor, fontSize: 13 }}>{size}</Text>}
      </View>
    </Pressable>
  )
}

/**
 * A message's voice notes, its photos and videos as an album, and its files as rows to open. It sits inside the message's one element for screen readers, which open these from the message's actions.
 */
const MessageAttachments = ({
  attachments,
  textColor,
  mutedColor,
  accent,
  isUnheard = false,
  onOpenMedia,
  onPlayVoice,
}: Props) => {
  const media = attachments.filter(isMedia)
  const files = attachments.filter((attachment) => attachment.kind === AttachmentKind.file)
  const voiceNotes = attachments.filter((attachment) => attachment.kind === AttachmentKind.audio)
  const album = albumLayoutOf(media)

  return (
    <View style={styles.attachments}>
      {voiceNotes.map((attachment) => (
        <VoiceNoteView
          key={attachment.id}
          attachment={attachment}
          textColor={textColor}
          mutedColor={mutedColor}
          accent={accent}
          isUnheard={isUnheard}
          onPlay={() => {
            onPlayVoice(attachment)
          }}
        />
      ))}
      {media.length > 0 && (
        <Pressable
          accessibilityRole='imagebutton'
          style={[styles.album, { height: album.height }]}
          // One press area, opening the tile nearest the touch, so the gaps between them open one too
          onPress={({ nativeEvent }) => {
            onOpenMedia(nearestTileOf(album.tiles, nativeEvent.locationX, nativeEvent.locationY))
          }}
        >
          {album.tiles.map((tile) => {
            const attachment = media[tile.index]
            return (
              attachment && (
                <MediaTile
                  key={attachment.id}
                  attachment={attachment}
                  tile={tile}
                  count={media.length}
                  more={tile.index === album.tiles.length - 1 ? album.more : 0}
                />
              )
            )
          })}
        </Pressable>
      )}
      {files.map((attachment) => (
        <FileRow
          key={attachment.id}
          attachment={attachment}
          textColor={textColor}
          mutedColor={mutedColor}
          accent={accent}
        />
      ))}
    </View>
  )
}

export default MessageAttachments

const styles = StyleSheet.create({
  attachments: { gap: 6, marginBottom: 4 },
  album: { width: 248, borderRadius: 12, overflow: 'hidden' },
  tile: { position: 'absolute', backgroundColor: '#00000022' },
  videoBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#00000088',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  more: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#00000066',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: { color: '#ffffff', fontSize: 26, fontWeight: '700' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200, maxWidth: 260 },
  fileIcon: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  fileText: { flex: 1, minWidth: 0 },
  fileName: { fontSize: 15, fontWeight: '500' },
})
