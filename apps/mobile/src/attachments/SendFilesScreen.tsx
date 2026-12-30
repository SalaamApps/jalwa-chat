import attachmentKindOf from '@jalwa/client/attachmentKindOf'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Image } from 'expo-image'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { formatSize } from '@jalwa/client/fileSizes'
import pickedProblemOf from '@jalwa/client/pickedProblemOf'
import ImageEditor from './ImageEditor.tsx'
import { isShownImage, type PickedFile } from './pickedFiles.ts'
import { FileProblemError } from './sendFiles.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  files: PickedFile[]
  onChangeFiles: (files: PickedFile[]) => void
  // Resolves once the message is written, so the screen can close
  onSend: (caption: string, isHd: boolean) => Promise<void>
  onClose: () => void
  // What the caption starts as, such as text shared with the files from another app or kept in a draft
  initialCaption?: string
  initialHd?: boolean
  // The caption or HD changed, for the draft that keeps them
  onChangeDraft?: (caption: string, isHd: boolean) => void
}

const VideoPreview = ({ uri }: { uri: string }) => {
  const player = useVideoPlayer(uri)
  return <VideoView style={styles.preview} player={player} nativeControls contentFit='contain' />
}

const Preview = ({ file }: { file: PickedFile }) => {
  const kind = attachmentKindOf(file.contentType)
  if (kind === AttachmentKind.image) {
    return (
      <Image source={{ uri: file.uri }} style={styles.preview} contentFit='contain' accessibilityLabel={file.name} />
    )
  }
  if (kind === AttachmentKind.video) return <VideoPreview key={file.uri} uri={file.uri} />
  return (
    <View style={[styles.preview, styles.center]}>
      <Icon name='document' size={64} color='#ffffff' />
      <Text style={styles.fileName}>{file.name}</Text>
      {file.sizeBytes !== null && <Text style={styles.fileSize}>{formatSize(file.sizeBytes)}</Text>}
    </View>
  )
}

/**
 * What goes before sending photos, videos or files: each to look at, edit a photo (crop, pen or blur), remove any, a
 * caption, and HD, which sends photos at full size rather than 1600 px on the long side.
 */
const SendFilesScreen = ({
  files,
  onChangeFiles,
  onSend,
  onClose,
  initialCaption = '',
  initialHd = false,
  onChangeDraft,
}: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [index, setIndex] = useState(0)
  const [caption, setCaption] = useState(initialCaption)
  const [isHd, setHd] = useState(initialHd)
  const [isSending, setSending] = useState(false)
  const [isEditing, setEditing] = useState(false)
  // Held at once, so a second tap before the screen redraws sends nothing twice
  const isSendingNow = useRef(false)
  const current = files[Math.min(index, files.length - 1)]
  const hasPhotos = files.some((file) => attachmentKindOf(file.contentType) === AttachmentKind.image)
  // A GIF would stop moving, and an image no phone shows goes as a file
  const canEdit = current !== undefined && isShownImage(current.contentType) && current.contentType !== 'image/gif'

  useEffect(() => {
    onChangeDraft?.(caption, isHd)
  }, [caption, isHd, onChangeDraft])

  // Stable, as the editor reopens the photo whenever it changes
  const handleCloseEditor = useCallback(() => {
    setEditing(false)
  }, [])

  const handleSend = async () => {
    const problem = pickedProblemOf(files)
    if (problem) {
      Alert.alert("Can't send these", problem)
      return
    }
    if (isSendingNow.current) return
    isSendingNow.current = true
    setSending(true)
    try {
      await onSend(caption.trim(), isHd)
    } catch (error) {
      if (error instanceof FileProblemError) {
        Alert.alert("Can't send these", error.message)
      } else {
        console.error('[FILES] Could not send', error)
        Alert.alert("Couldn't send", 'Something went wrong getting these ready. Try again.')
      }
    } finally {
      isSendingNow.current = false
      setSending(false)
    }
  }

  return (
    <Modal visible animationType='slide' onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView style={styles.screen} behavior='padding'>
        <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
          <Pressable
            testID='send-files-close'
            accessibilityRole='button'
            accessibilityLabel='Cancel'
            hitSlop={10}
            onPress={onClose}
          >
            <Icon name='close' size={26} color='#ffffff' />
          </Pressable>
          <View style={styles.barEnd}>
            {canEdit && (
              <Pressable
                testID='send-files-edit'
                accessibilityRole='button'
                accessibilityLabel={`Edit ${current.name}`}
                hitSlop={10}
                onPress={() => {
                  setEditing(true)
                }}
              >
                <Icon name='create-outline' size={24} color='#ffffff' />
              </Pressable>
            )}
            {hasPhotos && (
              <Pressable
                testID='send-files-hd'
                accessibilityRole='switch'
                accessibilityLabel='Send photos in HD'
                accessibilityState={{ checked: isHd }}
                style={[styles.hd, isHd && { backgroundColor: '#ffffff' }]}
                onPress={() => {
                  setHd((current) => !current)
                }}
              >
                <Text style={[styles.hdText, { color: isHd ? '#000000' : '#ffffff' }]}>HD</Text>
              </Pressable>
            )}
          </View>
        </View>
        <View style={styles.body}>{current && <Preview file={current} />}</View>
        {files.length > 1 && (
          <ScrollView horizontal contentContainerStyle={styles.strip} showsHorizontalScrollIndicator={false}>
            {files.map((file, at) => (
              <Pressable
                key={`${at}:${file.uri}`}
                accessibilityRole='button'
                accessibilityLabel={`Show ${file.name}`}
                style={[styles.thumb, at === index && { borderColor: theme.accent }]}
                onPress={() => {
                  setIndex(at)
                }}
              >
                {attachmentKindOf(file.contentType) === AttachmentKind.file ? (
                  <Icon name='document' size={26} color='#ffffff' />
                ) : (
                  <Image source={{ uri: file.uri }} style={StyleSheet.absoluteFill} contentFit='cover' />
                )}
              </Pressable>
            ))}
          </ScrollView>
        )}
        <View style={[styles.footer, { paddingBottom: insets.bottom + 8 }]}>
          {current && (
            <Pressable
              testID='send-files-remove'
              accessibilityRole='button'
              accessibilityLabel={`Remove ${current.name}`}
              hitSlop={8}
              style={styles.remove}
              onPress={() => {
                const left = files.filter((file) => file !== current)
                setIndex((at) => Math.max(0, Math.min(at, left.length - 1)))
                if (left.length === 0) onClose()
                else onChangeFiles(left)
              }}
            >
              <Icon name='trash-outline' size={24} color='#ffffff' />
            </Pressable>
          )}
          <TextInput
            testID='send-files-caption'
            style={styles.caption}
            placeholder='Add a caption'
            placeholderTextColor='#adb5bd'
            value={caption}
            onChangeText={setCaption}
            multiline
          />
          <Pressable
            testID='send-files-send'
            accessibilityRole='button'
            accessibilityLabel={`Send ${files.length === 1 ? 'it' : `${files.length}`}`}
            disabled={isSending}
            style={[styles.send, { backgroundColor: theme.accent }]}
            onPress={() => void handleSend()}
          >
            {isSending ? (
              <ActivityIndicator color={theme.onAccent} />
            ) : (
              <Icon name='send' size={20} color={theme.onAccent} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {isEditing && current && (
        <ImageEditor
          file={current}
          onDone={(edited) => {
            onChangeFiles(files.map((file) => (file === current ? edited : file)))
            setEditing(false)
          }}
          onClose={handleCloseEditor}
        />
      )}
    </Modal>
  )
}

export default SendFilesScreen

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  barEnd: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  hd: { borderWidth: 1.5, borderColor: '#ffffff', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  hdText: { fontWeight: '800', fontSize: 14 },
  body: { flex: 1 },
  preview: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  fileName: { color: '#ffffff', fontSize: 17, fontWeight: '600', textAlign: 'center' },
  fileSize: { color: '#adb5bd', fontSize: 14 },
  strip: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#343a40',
  },
  footer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 8 },
  // As tall as the send button, as the footer lines up along the bottom for a caption that grows
  remove: { height: 44, justifyContent: 'center' },
  caption: {
    flex: 1,
    color: '#ffffff',
    backgroundColor: '#212529',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 16,
    maxHeight: 120,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
