// The edits to a photo before it is sent, in the photo's own pixels, so they don't depend on the screen they were made
// on. Shared by the phone's and the web's editors.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; width: number; height: number }

export type ImageEdit =
  { kind: 'stroke'; points: Point[]; width: number } | { kind: 'blur'; rect: Rect } | { kind: 'crop'; rect: Rect }

export type EditTool = ImageEdit['kind']

// Where a photo sits in a box it is fitted into, whole and centred
export type Fit = { scale: number; x: number; y: number }

// A box smaller than this, in the photo's pixels, is taken as a slip of the finger rather than an edit
const RECT_MIN_PX = 8

export const fitOf = (image: { width: number; height: number }, box: { width: number; height: number }): Fit => {
  const scale = Math.min(box.width / image.width, box.height / image.height)
  return { scale, x: (box.width - image.width * scale) / 2, y: (box.height - image.height * scale) / 2 }
}

// A point on the screen as a point in the photo, kept inside it
export const toImagePoint = (point: Point, fit: Fit, image: { width: number; height: number }): Point => ({
  x: Math.min(Math.max((point.x - fit.x) / fit.scale, 0), image.width),
  y: Math.min(Math.max((point.y - fit.y) / fit.scale, 0), image.height),
})

// The box between two corners dragged from one to the other, in whichever direction
export const rectOf = (from: Point, to: Point): Rect => ({
  x: Math.min(from.x, to.x),
  y: Math.min(from.y, to.y),
  width: Math.abs(to.x - from.x),
  height: Math.abs(to.y - from.y),
})

export const isBigEnough = (rect: Rect) => rect.width >= RECT_MIN_PX && rect.height >= RECT_MIN_PX

// A pen line that reads at the photo's size, about a 150th of its long side
export const strokeWidthOf = (image: { width: number; height: number }) =>
  Math.max(4, Math.round(Math.max(image.width, image.height) / 150))

// Strong enough that faces and writing can't be made out, by the box's size
export const blurSigmaOf = (rect: Rect) => Math.max(8, Math.min(rect.width, rect.height) / 6)

// The part of the photo that is kept: the last crop, or all of it, in whole pixels inside the photo, as a part pixel
// would soften the picture and could leave an empty edge
export const cropOf = (edits: ImageEdit[], image: { width: number; height: number }): Rect => {
  let crop: Rect = { x: 0, y: 0, width: image.width, height: image.height }
  for (const edit of edits) if (edit.kind === 'crop') crop = edit.rect

  const x = Math.max(0, Math.floor(crop.x))
  const y = Math.max(0, Math.floor(crop.y))
  return {
    x,
    y,
    width: Math.max(1, Math.min(Math.round(crop.width), image.width - x)),
    height: Math.max(1, Math.min(Math.round(crop.height), image.height - y)),
  }
}

// Blurs go on the photo and the pen on top, whatever order they were made in, so a blur never wipes a line out
export const drawOrderOf = (edits: ImageEdit[]) => [
  ...edits.filter((edit) => edit.kind === 'blur'),
  ...edits.filter((edit) => edit.kind === 'stroke'),
]
