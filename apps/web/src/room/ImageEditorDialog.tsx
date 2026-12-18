import {
  blurSigmaOf,
  cropOf,
  drawOrderOf,
  type EditTool,
  type ImageEdit,
  isBigEnough,
  type Point,
  rectOf,
  strokeWidthOf,
  toImagePoint,
} from '@jalwa/client/imageEdits'
import { Brush, Crop, EyeOff, Undo2 } from 'lucide-react'
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'

type Props = {
  file: File
  // The edited photo, in place of the one picked
  onDone: (file: File) => void
  onClose: () => void
}

// keep in sync with EDIT_MAX_PX and PEN_COLOUR on the phone
const EDIT_MAX_PX = 4096
const PEN_COLOUR = '#e03131'

const TOOLS = [
  { tool: 'crop', label: 'Crop', Icon: Crop, hint: 'Drag over the part to keep.' },
  { tool: 'stroke', label: 'Pen', Icon: Brush, hint: 'Draw on the photo.' },
  { tool: 'blur', label: 'Blur', Icon: EyeOff, hint: 'Drag over what to hide, such as a face.' },
] as const satisfies { tool: EditTool; label: string; Icon: unknown; hint: string }[]

const loadImage = (file: File) =>
  createImageBitmap(file).then(async (bitmap) => {
    const longest = Math.max(bitmap.width, bitmap.height)
    if (longest <= EDIT_MAX_PX) return bitmap
    const scale = EDIT_MAX_PX / longest
    const smaller = await createImageBitmap(bitmap, {
      resizeWidth: Math.round(bitmap.width * scale),
      resizeHeight: Math.round(bitmap.height * scale),
      resizeQuality: 'high',
    })
    bitmap.close()
    return smaller
  })

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/**
 * Draws the photo and its edits, in the photo's pixels, on white so see-through parts don't turn black in a JPEG.
 * Blurs go first, so the pen is never blurred. A blur is made by drawing the part small and back large, which every
 * browser can do, where a canvas filter is missing from some.
 */
const drawEdits = (context: CanvasRenderingContext2D, image: ImageBitmap, edits: ImageEdit[]) => {
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, image.width, image.height)
  context.drawImage(image, 0, 0)

  for (const edit of drawOrderOf(edits)) {
    if (edit.kind === 'blur') {
      const { x, y, width, height } = edit.rect
      const factor = blurSigmaOf(edit.rect)
      const small = canvasOf(Math.max(1, Math.round(width / factor)), Math.max(1, Math.round(height / factor)))
      const smallContext = small.getContext('2d')
      if (!smallContext) continue
      smallContext.drawImage(image, x, y, width, height, 0, 0, small.width, small.height)
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(small, 0, 0, small.width, small.height, x, y, width, height)
    } else {
      const [first, ...rest] = edit.points
      if (!first) continue
      context.beginPath()
      context.moveTo(first.x, first.y)
      // A click leaves a dot
      if (rest.length === 0) context.lineTo(first.x + 0.1, first.y)
      for (const point of rest) context.lineTo(point.x, point.y)
      context.strokeStyle = PEN_COLOUR
      context.lineWidth = edit.width
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.stroke()
    }
  }
}

const withExtension = (name: string, extension: string) => `${name.replace(/\.[^.]+$/, '')}.${extension}`

const saveEdited = async (file: File, image: ImageBitmap, edits: ImageEdit[]) => {
  const crop = cropOf(edits, image)
  const canvas = canvasOf(crop.width, crop.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser can’t edit photos')
  context.translate(-crop.x, -crop.y)
  drawEdits(context, image, edits)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.92)
  })
  if (!blob) throw new Error('The edited photo could not be saved')
  return new File([blob], withExtension(file.name, 'jpg'), { type: 'image/jpeg' })
}

/**
 * Edits a photo before it is sent, as on the phone: crop it, draw on it with a red pen, or blur a part of it, such as
 * a face or a name. Each change can be undone, and nothing changes the photo until Done.
 */
const ImageEditorDialog = ({ file, onDone, onClose }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<ImageBitmap | null>(null)
  const [tool, setTool] = useState<EditTool>('crop')
  const [edits, setEdits] = useState<ImageEdit[]>([])
  const [saving, setSaving] = useState(false)
  const start = useRef<Point | null>(null)
  // The edit being dragged, in a ref and drawn once a frame, as a pointer moves far more often than the screen redraws
  const draft = useRef<ImageEdit | null>(null)
  const frame = useRef(0)
  // In a ref, so a new function from the composer never loads the photo again and loses the edits
  const latestOnClose = useRef(onClose)
  latestOnClose.current = onClose

  useEffect(() => {
    let isCurrent = true
    let loaded: ImageBitmap | null = null
    loadImage(file).then(
      (bitmap) => {
        if (!isCurrent) {
          bitmap.close()
          return
        }
        loaded = bitmap
        setImage(bitmap)
      },
      (error: unknown) => {
        if (!isCurrent) return
        console.warn('[FILES] Could not open the photo to edit', error)
        toast.error('Can’t edit this photo', { description: 'Send it as it is, or pick it again.' })
        latestOnClose.current()
      },
    )
    return () => {
      isCurrent = false
      loaded?.close()
    }
  }, [file])

  // Draws the edits, and the dark around the part a crop keeps
  const draw = useCallback(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!image || !context) return
    const shown = draft.current ? [...edits, draft.current] : edits
    drawEdits(
      context,
      image,
      shown.filter((edit) => edit.kind !== 'crop'),
    )
    if (!shown.some((edit) => edit.kind === 'crop')) return

    const crop = cropOf(shown, image)
    context.fillStyle = 'rgba(0, 0, 0, 0.6)'
    context.beginPath()
    context.rect(0, 0, image.width, image.height)
    context.rect(crop.x, crop.y, crop.width, crop.height)
    context.fill('evenodd')
    context.strokeStyle = '#ffffff'
    context.lineWidth = Math.max(2, image.width / 400)
    context.strokeRect(crop.x, crop.y, crop.width, crop.height)
  }, [image, edits])

  // The frame may run after new edits are in, so it draws with the latest
  const latestDraw = useRef(draw)
  latestDraw.current = draw
  useEffect(() => {
    draw()
  }, [draw])
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
    },
    [],
  )

  const changeDraft = (edit: ImageEdit | null) => {
    draft.current = edit
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      latestDraw.current()
    })
  }

  const pointOf = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const fit = { scale: box.width / (image?.width ?? 1), x: box.left, y: box.top }
    return toImagePoint({ x: event.clientX, y: event.clientY }, fit, image ?? { width: 1, height: 1 })
  }

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!image) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointOf(event)
    start.current = point
    changeDraft(
      tool === 'stroke'
        ? { kind: 'stroke', points: [point], width: strokeWidthOf(image) }
        : { kind: tool, rect: rectOf(point, point) },
    )
  }

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = start.current
    const dragged = draft.current
    if (!from || !dragged) return
    const point = pointOf(event)
    // A stroke grows in place, as copying its points on every move gets slow on a long line
    if (dragged.kind === 'stroke') dragged.points.push(point)
    changeDraft(dragged.kind === 'stroke' ? dragged : { kind: dragged.kind, rect: rectOf(from, point) })
  }

  const handlePointerUp = () => {
    const dragged = draft.current
    start.current = null
    changeDraft(null)
    if (dragged && (dragged.kind === 'stroke' || isBigEnough(dragged.rect))) setEdits((done) => [...done, dragged])
  }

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
      toast.error('Couldn’t save the changes', { description: 'Try again, or send the photo as it is.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen && !saving) onClose()
      }}
    >
      <DialogContent className='sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>Edit photo</DialogTitle>
          <DialogDescription>{TOOLS.find((each) => each.tool === tool)?.hint}</DialogDescription>
        </DialogHeader>
        <div className='flex min-h-48 items-center justify-center rounded-lg bg-black'>
          {image && (
            <canvas
              ref={canvasRef}
              aria-label='Photo to edit'
              width={image.width}
              height={image.height}
              className='max-h-[60vh] max-w-full touch-none'
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
          )}
        </div>
        <div className='flex flex-wrap items-center gap-2' role='group' aria-label='Tools'>
          {TOOLS.map(({ tool: each, label, Icon }) => (
            <Button
              key={each}
              type='button'
              variant={tool === each ? 'default' : 'outline'}
              aria-pressed={tool === each}
              onClick={() => {
                setTool(each)
              }}
            >
              <Icon />
              {label}
            </Button>
          ))}
          <Button
            type='button'
            variant='ghost'
            className='ms-auto'
            disabled={edits.length === 0}
            onClick={() => {
              setEdits((done) => done.slice(0, -1))
            }}
          >
            <Undo2 />
            Undo
          </Button>
        </div>
        <DialogFooter>
          <Button type='button' variant='outline' disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type='button' disabled={saving || !image} onClick={() => void handleDone()}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ImageEditorDialog
