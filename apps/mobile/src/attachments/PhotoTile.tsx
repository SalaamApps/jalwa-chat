import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Image } from 'expo-image'
import { Pressable, type StyleProp, StyleSheet, Text, type ViewStyle } from 'react-native'

import { formatDuration } from '@jalwa/client/fileSizes'
import useFileSource from './useFileSource.ts'

type Props = {
  attachment: Pick<AttachmentRow, 'id' | 'kind' | 'stored_file_id' | 'thumbhash' | 'duration_ms'>
  // Said after "Photo" or "Video", such as who sent it
  about?: string
  // Its size
  style: StyleProp<ViewStyle>
  onPress: () => void
}

// A photo or video in a grid of them
const PhotoTile = ({ attachment, about, style, onPress }: Props) => {
  const source = useFileSource(attachment.kind === AttachmentKind.image ? attachment.stored_file_id : null)
  const isVideo = attachment.kind === AttachmentKind.video
  const what = isVideo ? 'Video' : 'Photo'

  return (
    <Pressable
      accessibilityRole='imagebutton'
      accessibilityLabel={about ? `${what}, ${about}` : what}
      style={style}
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

export default PhotoTile

const styles = StyleSheet.create({
  duration: { position: 'absolute', left: 6, bottom: 4, color: '#ffffff', fontSize: 12, fontWeight: '600' },
})
