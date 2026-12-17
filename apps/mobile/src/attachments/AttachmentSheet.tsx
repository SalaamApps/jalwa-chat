import { CameraView, useCameraPermissions } from 'expo-camera'
import { File } from 'expo-file-system'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { Asset, presentPermissionsPicker } from 'expo-media-library'
import { useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import { sizeOf } from './files.ts'
import { formatDuration } from '@jalwa/client/fileSizes'
import { contentTypeOf, type PickedFile } from './pickedFiles.ts'
import useRecentMedia, { type RecentMedia } from './useRecentMedia.ts'
import Icon, { type IconName } from '../components/Icon.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

export type AttachChoice = 'camera' | 'poll' | 'task' | 'event'

type Props = {
  visible: boolean
  // A thread takes photos and files, but its polls, tasks and events would go to the room
  canSendPolls: boolean
  canSendEvents: boolean
  canSendTasks: boolean
  // Photos and files, for those who may upload them
  canSendFiles: boolean
  onClose: () => void
  // Photos, videos or files chosen, for the send screen
  onPick: (files: PickedFile[]) => void
  onChoose: (choice: AttachChoice) => void
}

const PICK_MAX = 10
const TILE_TARGET = 110
const GAP = 3

// A library photo or video as a file to send: the library hands over the full-size original
const pickedFromLibrary = async (item: RecentMedia): Promise<PickedFile> => {
  const uri = await new Asset(item.id).getUri()
  return {
    uri,
    name: item.name,
    contentType: contentTypeOf(item.name, item.isVideo ? 'video/quicktime' : 'image/jpeg'),
    sizeBytes: sizeOf(uri),
    width: item.width,
    height: item.height,
    durationMs: item.durationMs,
  }
}

const pickFromGallery = async (): Promise<PickedFile[]> => {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: PICK_MAX,
    orderedSelection: true,
    quality: 1,
  })
  if (result.canceled) return []
  return result.assets.map((asset) => {
    const name = asset.fileName ?? (asset.type === 'video' ? 'video.mov' : 'photo.jpg')
    return {
      uri: asset.uri,
      name,
      contentType: asset.mimeType ?? contentTypeOf(name),
      sizeBytes: asset.fileSize ?? sizeOf(asset.uri),
      width: asset.width,
      height: asset.height,
      // The picker gives milliseconds
      durationMs: asset.duration ?? null,
    }
  })
}

const pickFromFiles = async (): Promise<PickedFile[]> => {
  const result = await File.pickFileAsync({ multipleFiles: true })
  if (result.canceled) return []
  return result.result.map((file) => ({
    uri: file.uri,
    name: file.name,
    contentType: file.type || contentTypeOf(file.name),
    sizeBytes: file.size,
  }))
}

const RoundChoice = ({
  testID,
  label,
  icon,
  color,
  onPress,
}: {
  testID: string
  label: string
  icon: IconName
  color: string
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      style={styles.choice}
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
    >
      <View style={[styles.round, { backgroundColor: color }]}>
        <Icon name={icon} size={22} color='#ffffff' />
      </View>
      <Text style={{ color: theme.text, fontSize: 12 }}>{label}</Text>
    </Pressable>
  )
}

/**
 * The attachment sheet, as in WhatsApp: Gallery, File, Poll, Task and Event along the top, then a camera tile and the newest
 * photos and videos. Tapping photos picks up to ten, numbered in the order picked; Add takes them to the send screen.
 */
const AttachmentSheet = ({
  visible,
  canSendPolls,
  canSendTasks,
  canSendEvents,
  canSendFiles,
  onClose,
  onPick,
  onChoose,
}: Props) => {
  const theme = useTheme()
  const { width, height } = useWindowDimensions()
  const recent = useRecentMedia(visible && canSendFiles)
  // The tile shows what the camera sees once the person has let Jalwa use it; it never asks here
  const [cameraPermission] = useCameraPermissions()
  const [picked, setPicked] = useState<RecentMedia[]>([])
  const [isAdding, setAdding] = useState(false)
  const gridWidth = Math.min(width, 640) - 32
  const columns = Math.max(3, Math.round(gridWidth / TILE_TARGET))
  const tile = Math.floor((gridWidth - GAP * (columns - 1)) / columns)

  const close = () => {
    setPicked([])
    onClose()
  }

  // The system's own pickers open once this sheet has gone, as iOS shows one at a time
  const pickThen = (pick: () => Promise<PickedFile[]>) => {
    close()
    afterSheetCloses(() => {
      pick()
        .then((files) => {
          if (files.length > 0) onPick(files)
        })
        .catch((error: unknown) => {
          console.warn('[FILES] Could not pick', error)
        })
    })
  }

  const handleAdd = async () => {
    setAdding(true)
    try {
      const files = await Promise.all(picked.map(pickedFromLibrary))
      close()
      afterSheetCloses(() => {
        onPick(files)
      })
    } catch (error) {
      console.warn('[FILES] Could not read the photos', error)
    } finally {
      setAdding(false)
    }
  }

  const toggle = (item: RecentMedia) => {
    setPicked((current) =>
      current.some((each) => each.id === item.id)
        ? current.filter((each) => each.id !== item.id)
        : [...current, item].slice(0, PICK_MAX),
    )
  }

  const choices = [
    ...(canSendFiles
      ? [
          {
            key: 'gallery',
            label: 'Gallery',
            icon: 'images' as const,
            color: '#7048e8',
            onPress: () => {
              pickThen(pickFromGallery)
            },
          },
          {
            key: 'file',
            label: 'File',
            icon: 'document' as const,
            color: '#1c7ed6',
            onPress: () => {
              pickThen(pickFromFiles)
            },
          },
        ]
      : []),
    ...(canSendPolls
      ? [
          {
            key: 'poll',
            label: 'Poll',
            icon: 'stats-chart' as const,
            color: '#f08c00',
            onPress: () => {
              close()
              afterSheetCloses(() => {
                onChoose('poll')
              })
            },
          },
        ]
      : []),
    ...(canSendTasks
      ? [
          {
            key: 'task',
            label: 'Task',
            icon: 'checkbox' as const,
            color: '#2f9e44',
            onPress: () => {
              close()
              afterSheetCloses(() => {
                onChoose('task')
              })
            },
          },
        ]
      : []),
    ...(canSendEvents
      ? [
          {
            key: 'event',
            label: 'Event',
            icon: 'calendar' as const,
            color: '#e64980',
            onPress: () => {
              close()
              afterSheetCloses(() => {
                onChoose('event')
              })
            },
          },
        ]
      : []),
  ]

  const isDenied = recent.permission && !recent.permission.granted && !recent.permission.canAskAgain

  return (
    <Sheet visible={visible} onClose={close}>
      <View style={styles.top}>
        {picked.length > 0 ? (
          <Pressable
            testID='attach-add'
            accessibilityRole='button'
            disabled={isAdding}
            style={[styles.add, { backgroundColor: theme.accent }]}
            onPress={() => void handleAdd()}
          >
            <Text style={[styles.addText, { color: theme.onAccent }]}>
              Add {picked.length} {picked.length === 1 ? 'photo' : 'photos'}
            </Text>
          </Pressable>
        ) : (
          choices.map((choice) => (
            <RoundChoice
              key={choice.key}
              testID={`attach-${choice.key}`}
              label={choice.label}
              icon={choice.icon}
              color={choice.color}
              onPress={choice.onPress}
            />
          ))
        )}
      </View>
      {canSendFiles && recent.isLimited && (
        <Text style={[styles.note, { color: theme.textMuted }]}>
          Jalwa sees only the photos you chose.{' '}
          <Text
            style={{ color: theme.accent, fontWeight: '600' }}
            accessibilityRole='link'
            onPress={() => {
              presentPermissionsPicker()
                .then(recent.reload)
                .catch((error: unknown) => {
                  console.warn('[FILES] Could not open the photo picker', error)
                })
            }}
          >
            Manage
          </Text>
        </Text>
      )}
      {canSendFiles && isDenied && (
        <Pressable accessibilityRole='button' onPress={() => void Linking.openSettings()}>
          <Text style={[styles.note, { color: theme.textMuted }]}>
            To pick from your photos here, allow Jalwa to see them in{' '}
            <Text style={{ color: theme.accent, fontWeight: '600' }}>Settings</Text>.
          </Text>
        </Pressable>
      )}
      {canSendFiles && (
        <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={styles.grid}>
          <Pressable
            testID='attach-camera'
            accessibilityRole='button'
            accessibilityLabel='Camera'
            style={[styles.camera, { width: tile, height: tile }]}
            onPress={() => {
              close()
              afterSheetCloses(() => {
                onChoose('camera')
              })
            }}
          >
            {visible && cameraPermission?.granted && (
              <CameraView style={StyleSheet.absoluteFill} facing='back' active={visible} />
            )}
            <Icon name='camera' size={28} color='#ffffff' />
            <Text style={styles.cameraLabel}>Camera</Text>
          </Pressable>
          {recent.media.map((item, index) => {
            const order = picked.findIndex((each) => each.id === item.id)
            return (
              <Pressable
                key={item.id}
                testID={`attach-recent-${index}`}
                accessibilityRole='checkbox'
                accessibilityState={{ checked: order >= 0 }}
                accessibilityLabel={`${item.isVideo ? 'Video' : 'Photo'} ${index + 1}${order >= 0 ? `, picked ${order + 1}` : ''}`}
                onPress={() => {
                  toggle(item)
                }}
              >
                <Image
                  source={{ uri: item.previewUri }}
                  style={{ width: tile, height: tile }}
                  contentFit='cover'
                  recyclingKey={item.id}
                />
                {item.isVideo && item.durationMs !== null && (
                  <Text style={styles.duration}>{formatDuration(item.durationMs)}</Text>
                )}
                <View
                  style={[
                    styles.pick,
                    order >= 0
                      ? { backgroundColor: theme.accent, borderColor: theme.accent }
                      : { borderColor: '#ffffff' },
                  ]}
                >
                  {order >= 0 && <Text style={styles.pickText}>{order + 1}</Text>}
                </View>
              </Pressable>
            )
          })}
        </ScrollView>
      )}
    </Sheet>
  )
}

export default AttachmentSheet

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', minHeight: 76 },
  choice: { alignItems: 'center', gap: 4, minWidth: 64 },
  round: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  add: { flex: 1, borderRadius: 24, alignItems: 'center', paddingVertical: 14 },
  addText: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 14, paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  camera: { backgroundColor: '#212529', alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' },
  cameraLabel: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  duration: { position: 'absolute', left: 6, bottom: 4, color: '#ffffff', fontSize: 12, fontWeight: '600' },
  pick: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
})
