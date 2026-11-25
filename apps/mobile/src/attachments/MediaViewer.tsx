import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Image } from 'expo-image'
import * as MediaLibrary from 'expo-media-library'
import * as Sharing from 'expo-sharing'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { downloadFile } from './files.ts'
import useFileSource, { fileUrlOf } from './useFileSource.ts'
import { markDownloaded } from '../settings/mediaDownloads.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Icon, { type IconName } from '../components/Icon.tsx'

type Props = {
  // A message's photos and videos, and which one to open at; null when closed
  media: AttachmentRow[]
  startIndex: number | null
  onClose: () => void
}

const PhotoPage = ({ attachment, width, height }: { attachment: AttachmentRow; width: number; height: number }) => {
  const source = useFileSource(attachment.stored_file_id, { isOpened: true })
  // The room's blurred copy shows the photo once it's here
  useEffect(() => {
    if (source) markDownloaded()
  }, [source])
  const image = (
    <Image
      style={{ width, height }}
      source={source}
      placeholder={attachment.thumbhash ? { thumbhash: attachment.thumbhash } : null}
      placeholderContentFit='contain'
      contentFit='contain'
      accessibilityLabel='Photo'
    />
  )
  // shortcut: pinch to zoom is iOS's own ScrollView zoom; Android shows the photo fitted, add a zoom view if asked
  return Platform.OS === 'ios' ? (
    <ScrollView
      style={{ width, height }}
      maximumZoomScale={4}
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    >
      {image}
    </ScrollView>
  ) : (
    image
  )
}

const VideoPage = ({
  attachment,
  isActive,
  width,
  height,
}: {
  attachment: AttachmentRow
  isActive: boolean
  width: number
  height: number
}) => {
  const { request } = useSession()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    fileUrlOf(request, attachment.stored_file_id)
      .then(setUrl)
      .catch((error: unknown) => {
        console.warn('[FILES] Could not find the video', error)
      })
  }, [request, attachment.stored_file_id])
  const player = useVideoPlayer(url)
  useEffect(() => {
    if (isActive && url) player.play()
    else player.pause()
  }, [isActive, url, player])

  return url ? (
    <VideoView style={{ width, height }} player={player} nativeControls contentFit='contain' />
  ) : (
    <View style={[{ width, height }, styles.center]}>
      <ActivityIndicator color='#ffffff' />
    </View>
  )
}

const BarButton = ({
  testID,
  icon,
  label,
  onPress,
}: {
  testID: string
  icon: IconName
  label: string
  onPress: () => void
}) => (
  <Pressable testID={testID} accessibilityRole='button' accessibilityLabel={label} hitSlop={10} onPress={onPress}>
    <Icon name={icon} size={24} color='#ffffff' />
  </Pressable>
)

/**
 * A message's photos and videos full screen, swiping between them, with Save to Photos and Share. Photos zoom with a
 * pinch on iPhone; videos play with the system's controls.
 */
const MediaViewer = ({ media, startIndex, onClose }: Props) => {
  const { request } = useSession()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [index, setIndex] = useState(startIndex ?? 0)
  const [isBusy, setBusy] = useState(false)
  const current = media[index]

  // The file on the phone, downloaded once, to save or share
  const withFile = async (use: (uri: string) => Promise<void>) => {
    if (!current) return
    setBusy(true)
    try {
      const url = await fileUrlOf(request, current.stored_file_id)
      const file = await downloadFile(current.stored_file_id, current.name, url)
      await use(file.uri)
    } catch (error) {
      console.warn('[FILES] Could not save or share', error)
      Alert.alert("Couldn't get it", 'Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleSave = () =>
    withFile(async (uri) => {
      const { granted } = await MediaLibrary.requestPermissionsAsync(true)
      if (!granted) {
        Alert.alert('Jalwa can’t save to Photos', 'Allow it in Settings to save photos and videos.')
        return
      }
      await MediaLibrary.Asset.create(uri)
      Alert.alert(current?.kind === AttachmentKind.video ? 'Video saved' : 'Photo saved')
    })

  return (
    <Modal
      visible={startIndex !== null}
      animationType='fade'
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape']}
    >
      <View style={styles.screen}>
        <FlatList
          data={media}
          horizontal
          pagingEnabled
          initialScrollIndex={startIndex ?? 0}
          getItemLayout={(_, at) => ({ length: width, offset: width * at, index: at })}
          keyExtractor={(attachment) => attachment.id}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
          }}
          renderItem={({ item, index: at }) =>
            item.kind === AttachmentKind.video ? (
              <VideoPage attachment={item} isActive={at === index} width={width} height={height} />
            ) : (
              <PhotoPage attachment={item} width={width} height={height} />
            )
          }
        />
        <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
          <BarButton testID='viewer-close' icon='close' label='Close' onPress={onClose} />
          <Text style={styles.count}>{media.length > 1 ? `${index + 1} of ${media.length}` : ''}</Text>
          {isBusy ? (
            <ActivityIndicator color='#ffffff' />
          ) : (
            <View style={styles.actions}>
              <BarButton
                testID='viewer-save'
                icon='download-outline'
                label='Save to Photos'
                onPress={() => void handleSave()}
              />
              <BarButton
                testID='viewer-share'
                icon='share-outline'
                label='Share'
                onPress={() =>
                  void withFile((uri) => Sharing.shareAsync(uri, { mimeType: current?.content_type ?? undefined }))
                }
              />
            </View>
          )}
        </View>
      </View>
    </Modal>
  )
}

export default MediaViewer

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#00000066',
  },
  count: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 22 },
})
