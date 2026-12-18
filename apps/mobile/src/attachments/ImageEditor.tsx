import {
  cropOf,
  type EditTool,
  fitOf,
  type ImageEdit,
  isBigEnough,
  type Point,
  rectOf,
  strokeWidthOf,
  toImagePoint,
} from '@jalwa/client/imageEdits'
import { Canvas, FillType, Group, Path, Picture, Skia, type SkImage } from '@shopify/react-native-skia'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { loadForEditing, pictureOf, saveEdited } from './editImage.ts'
import type { PickedFile } from './pickedFiles.ts'
import Icon, { type IconName } from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  file: PickedFile
  // The edited photo, in place of the one picked
  onDone: (file: PickedFile) => void
  onClose: () => void
}

const TOOLS: { tool: EditTool; label: string; icon: IconName; hint: string }[] = [
  { tool: 'crop', label: 'Crop', icon: 'crop', hint: 'Drag over the part to keep' },
  { tool: 'stroke', label: 'Pen', icon: 'brush', hint: 'Draw on the photo' },
  { tool: 'blur', label: 'Blur', icon: 'eye-off', hint: 'Drag over what to hide, such as a face' },
]

/**
 * Edits a photo before it is sent: crop it, draw on it with a red pen, or blur a part of it, such as a face or a name.
 * Each change can be undone, and nothing changes the photo until Done.
 */
const ImageEditor = ({ file, onDone, onClose }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [image, setImage] = useState<SkImage | null>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [tool, setTool] = useState<EditTool>('crop')
  const [edits, setEdits] = useState<ImageEdit[]>([])
  const [draft, setDraft] = useState<ImageEdit | null>(null)
  const [saving, setSaving] = useState(false)
  const start = useRef<Point | null>(null)
  // The edit being made, read as the finger lifts, beside the state that draws it
  const draftNow = useRef<ImageEdit | null>(null)

  const changeDraft = (next: ImageEdit | null) => {
    draftNow.current = next
    setDraft(next)
  }

  // In a ref, so a new function from the screen never loads the photo again and loses the edits
  const latestOnClose = useRef(onClose)
  latestOnClose.current = onClose

  useEffect(() => {
    let isCurrent = true
    let loaded: SkImage | null = null
    loadForEditing(file).then(
      (image) => {
        if (!isCurrent) {
          image.dispose()
          return
        }
        loaded = image
        setImage(image)
      },
      (error: unknown) => {
        if (!isCurrent) return
        console.warn('[FILES] Could not open the photo to edit', error)
        Alert.alert('Can’t edit this photo', 'Send it as it is, or pick it again.')
        latestOnClose.current()
      },
    )
    return () => {
      isCurrent = false
      loaded?.dispose()
    }
  }, [file])

  const size = image ? { width: image.width(), height: image.height() } : null
  const fit = size && box.width > 0 ? fitOf(size, box) : null
  const shown = useMemo(() => {
    if (!image) return null
    return pictureOf(image, draft && draft.kind !== 'crop' ? [...edits, draft] : edits)
  }, [image, edits, draft])
  useEffect(() => () => shown?.dispose(), [shown])

  // The dark around the part a crop keeps
  const outsideCrop = useMemo(() => {
    if (!size) return null
    const all = draft?.kind === 'crop' ? [...edits, draft] : edits
    if (!all.some((edit) => edit.kind === 'crop')) return null
    const crop = cropOf(all, size)
    const cropRect = Skia.XYWHRect(crop.x, crop.y, crop.width, crop.height)
    const path = Skia.PathBuilder.Make()
      .addRect(Skia.XYWHRect(0, 0, size.width, size.height))
      .addRect(cropRect)
      .setFillType(FillType.EvenOdd)
      .build()
    return { path, border: Skia.PathBuilder.Make().addRect(cropRect).build() }
  }, [size, edits, draft])

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (event) => {
      if (!fit || !size) return
      const point = toImagePoint(event, fit, size)
      start.current = point
      changeDraft(
        tool === 'stroke'
          ? { kind: 'stroke', points: [point], width: strokeWidthOf(size) }
          : { kind: tool, rect: rectOf(point, point) },
      )
    },
    onUpdate: (event) => {
      if (!fit || !size || !start.current) return
      const point = toImagePoint(event, fit, size)
      const current = draftNow.current
      if (!current) return
      changeDraft(
        current.kind === 'stroke'
          ? { ...current, points: [...current.points, point] }
          : { kind: current.kind, rect: rectOf(start.current, point) },
      )
    },
    onFinalize: () => {
      start.current = null
      const current = draftNow.current
      changeDraft(null)
      if (current && (current.kind === 'stroke' || isBigEnough(current.rect))) setEdits((done) => [...done, current])
    },
  })

  const handleDone = async () => {
    if (!image || edits.length === 0) {
      onClose()
      return
    }
    setSaving(true)
    try {
      onDone(await saveEdited(file, image, edits))
    } catch (error) {
      console.warn('[FILES] Could not save the edited photo', error)
      Alert.alert('Couldn’t save the changes', 'Try again, or send the photo as it is.')
    } finally {
      setSaving(false)
    }
  }

  const hint = TOOLS.find((each) => each.tool === tool)?.hint

  return (
    <Modal visible animationType='fade' onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <GestureHandlerRootView style={styles.screen}>
        <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
          <Pressable testID='edit-photo-cancel' accessibilityRole='button' hitSlop={10} onPress={onClose}>
            <Text style={styles.barText}>Cancel</Text>
          </Pressable>
          <Pressable
            testID='edit-photo-undo'
            accessibilityRole='button'
            accessibilityLabel='Undo'
            disabled={edits.length === 0}
            hitSlop={10}
            onPress={() => {
              setEdits((done) => done.slice(0, -1))
            }}
          >
            <Icon name='undo' size={24} color={edits.length === 0 ? '#6c757d' : '#ffffff'} />
          </Pressable>
          <Pressable
            testID='edit-photo-done'
            accessibilityRole='button'
            disabled={saving || !image}
            hitSlop={10}
            onPress={() => void handleDone()}
          >
            {saving ? <ActivityIndicator color='#ffffff' /> : <Text style={[styles.barText, styles.done]}>Done</Text>}
          </Pressable>
        </View>
        <View
          style={styles.body}
          onLayout={(event) => {
            setBox({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })
          }}
        >
          {shown && fit ? (
            <GestureDetector gesture={pan}>
              <Canvas testID='edit-photo-canvas' style={StyleSheet.absoluteFill}>
                <Group transform={[{ translateX: fit.x }, { translateY: fit.y }, { scale: fit.scale }]}>
                  <Picture picture={shown} />
                  {outsideCrop && (
                    <>
                      <Path path={outsideCrop.path} color='rgba(0, 0, 0, 0.6)' />
                      <Path path={outsideCrop.border} color='#ffffff' style='stroke' strokeWidth={2 / fit.scale} />
                    </>
                  )}
                </Group>
              </Canvas>
            </GestureDetector>
          ) : (
            <ActivityIndicator style={StyleSheet.absoluteFill} color='#ffffff' />
          )}
        </View>
        <Text style={styles.hint}>{hint}</Text>
        <View style={[styles.tools, { paddingBottom: insets.bottom + 8 }]}>
          {TOOLS.map((each) => {
            const isSelected = each.tool === tool
            return (
              <Pressable
                key={each.tool}
                testID={`edit-photo-${each.label.toLowerCase()}`}
                accessibilityRole='button'
                accessibilityState={{ selected: isSelected }}
                style={[styles.tool, isSelected && { backgroundColor: theme.accent }]}
                onPress={() => {
                  setTool(each.tool)
                }}
              >
                <Icon name={each.icon} size={22} color={isSelected ? theme.onAccent : '#ffffff'} />
                <Text style={[styles.toolText, { color: isSelected ? theme.onAccent : '#ffffff' }]}>{each.label}</Text>
              </Pressable>
            )
          })}
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

export default ImageEditor

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  barText: { color: '#ffffff', fontSize: 17 },
  done: { fontWeight: '700' },
  body: { flex: 1 },
  hint: { color: '#adb5bd', fontSize: 14, textAlign: 'center', paddingTop: 8 },
  tools: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingTop: 10, paddingHorizontal: 16 },
  tool: {
    flex: 1,
    maxWidth: 120,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 12,
    backgroundColor: '#212529',
  },
  toolText: { fontSize: 14, fontWeight: '600' },
})
