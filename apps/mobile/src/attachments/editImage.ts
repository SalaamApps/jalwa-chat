import { blurSigmaOf, cropOf, drawOrderOf, type ImageEdit } from '@jalwa/client/imageEdits'
import {
  ClipOp,
  ImageFormat,
  PaintStyle,
  Skia,
  type SkCanvas,
  type SkImage,
  StrokeCap,
  StrokeJoin,
  TileMode,
} from '@shopify/react-native-skia'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { File, Paths } from 'expo-file-system'
import { v4 as uuid } from 'uuid'

import { type PickedFile, shrunkSizeOf } from './pickedFiles.ts'

// The long side a photo is edited at, plenty for HD while keeping the phone's memory in hand
const EDIT_MAX_PX = 4096
export const PEN_COLOUR = '#e03131'

const withExtension = (name: string, extension: string) => `${name.replace(/\.[^.]+$/, '')}.${extension}`

/**
 * The photo turned the way it is seen and no bigger than 4096 px on its long side, loaded for drawing. The phone's
 * own files can be turned by a tag rather than in their pixels, which the editor would otherwise show sideways.
 */
export const loadForEditing = async (picked: PickedFile) => {
  // A PNG keeps its see-through parts until drawEdits puts them on white, which a JPEG would turn black
  const format = picked.contentType === 'image/jpeg' ? SaveFormat.JPEG : SaveFormat.PNG
  // Its size as it is seen, rather than the picker's, which may be missing or the other way round
  const turned = await ImageManipulator.manipulate(picked.uri).renderAsync()
  const size = shrunkSizeOf(turned.width, turned.height, EDIT_MAX_PX)
  const context = ImageManipulator.manipulate(picked.uri)
  if (size) context.resize(size)
  const saved = await (await context.renderAsync()).saveAsync({ format, compress: 0.95 })
  turned.release()

  const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(saved.uri))
  if (!image) throw new Error('The photo could not be read')
  return image
}

// Draws the edits over the photo on a canvas, in the photo's pixels, for the screen and the saved file alike
export const drawEdits = (canvas: SkCanvas, image: SkImage, edits: ImageEdit[]) => {
  canvas.drawColor(Skia.Color('#ffffff'))
  canvas.drawImage(image, 0, 0)

  for (const edit of drawOrderOf(edits)) {
    if (edit.kind === 'blur') {
      const paint = Skia.Paint()
      const sigma = blurSigmaOf(edit.rect)
      paint.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null))
      canvas.save()
      canvas.clipRect(
        Skia.XYWHRect(edit.rect.x, edit.rect.y, edit.rect.width, edit.rect.height),
        ClipOp.Intersect,
        true,
      )
      canvas.drawImage(image, 0, 0, paint)
      canvas.restore()
    } else {
      const [first, ...rest] = edit.points
      if (!first) continue
      const builder = Skia.PathBuilder.Make().moveTo(first.x, first.y)
      // A tap leaves a dot
      if (rest.length === 0) builder.lineTo(first.x + 0.1, first.y)
      for (const point of rest) builder.lineTo(point.x, point.y)
      const path = builder.build()
      const paint = Skia.Paint()
      paint.setColor(Skia.Color(PEN_COLOUR))
      paint.setStyle(PaintStyle.Stroke)
      paint.setStrokeWidth(edit.width)
      paint.setStrokeCap(StrokeCap.Round)
      paint.setStrokeJoin(StrokeJoin.Round)
      paint.setAntiAlias(true)
      canvas.drawPath(path, paint)
    }
  }
}

// The photo and its edits as a picture, to draw on screen as they are made
export const pictureOf = (image: SkImage, edits: ImageEdit[]) => {
  const recorder = Skia.PictureRecorder()
  drawEdits(recorder.beginRecording(Skia.XYWHRect(0, 0, image.width(), image.height())), image, edits)
  return recorder.finishRecordingAsPicture()
}

/** The edited photo as a JPEG in the cache, cut to the crop, in place of the one picked. */
export const saveEdited = async (picked: PickedFile, image: SkImage, edits: ImageEdit[]): Promise<PickedFile> => {
  const size = { width: image.width(), height: image.height() }
  const surface = Skia.Surface.Make(size.width, size.height)
  if (!surface) throw new Error('There isn’t enough memory to edit this photo')
  drawEdits(surface.getCanvas(), image, edits)
  surface.flush()

  const crop = cropOf(edits, size)
  const edited = surface.makeImageSnapshot(Skia.XYWHRect(crop.x, crop.y, crop.width, crop.height))
  const width = edited.width()
  const height = edited.height()
  const bytes = edited.encodeToBytes(ImageFormat.JPEG, 92)
  // Freed now rather than when the garbage collector gets to them, as each is the photo's size in memory
  edited.dispose()
  surface.dispose()
  const file = new File(Paths.cache, `edited-${uuid()}.jpg`)
  await file.write(bytes)

  return {
    ...picked,
    uri: file.uri,
    name: withExtension(picked.name, 'jpg'),
    contentType: 'image/jpeg',
    sizeBytes: file.size,
    width,
    height,
  }
}
