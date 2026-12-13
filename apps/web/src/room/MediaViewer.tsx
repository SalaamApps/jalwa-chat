import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { type KeyboardEvent, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.tsx'
import useFileUrl, { openFile } from './useFileUrl.ts'

type Props = {
  media: AttachmentRow[]
  startIndex: number
  // Who sent the one shown, under its name
  senderNameOf: (attachment: AttachmentRow) => string
  onClose: () => void
}

const Shown = ({ attachment }: { attachment: AttachmentRow }) => {
  const { url, hasFailed, retry } = useFileUrl(attachment.stored_file_id)

  if (hasFailed) return <p className='text-white/80'>This file couldn’t be loaded.</p>
  if (!url) return null
  if (attachment.kind === AttachmentKind.video) {
    // A link that ran out while the viewer stayed open asks for a fresh one
    return <video className='max-h-full max-w-full' src={url} controls autoPlay onError={retry} />
  }
  return <img className='max-h-full max-w-full object-contain' src={url} alt={attachment.name} onError={retry} />
}

/** A message's photos and videos, one at a time over the page, with the arrow keys moving between them. */
const MediaViewer = ({ media, startIndex, senderNameOf, onClose }: Props) => {
  const [index, setIndex] = useState(startIndex)
  const shown = media[index]
  if (!shown) return null

  const move = (step: number) => {
    setIndex((current) => Math.min(media.length - 1, Math.max(0, current + step)))
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') move(-1)
    if (event.key === 'ArrowRight') move(1)
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent
        className='flex h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] flex-col gap-3 bg-black/95 p-3 text-white ring-0 sm:max-w-[calc(100vw-2rem)] [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:hover:bg-white/10'
        onKeyDown={handleKeyDown}
      >
        <div className='flex items-center gap-3 pr-10'>
          <div className='min-w-0 flex-1'>
            <DialogTitle className='truncate text-white'>{shown.name}</DialogTitle>
            <DialogDescription className='text-white/70'>
              {senderNameOf(shown)}
              {media.length > 1 && ` · ${index + 1} of ${media.length}`}
            </DialogDescription>
          </div>
          <Button
            variant='ghost'
            size='sm'
            className='text-white hover:bg-white/10 hover:text-white'
            onClick={() => {
              openFile(shown.stored_file_id).catch((error: unknown) => {
                console.error('[ROOM] Could not open the file', error)
              })
            }}
          >
            <Download />
            Download
          </Button>
        </div>
        <div className='relative flex min-h-0 flex-1 items-center justify-center'>
          <Shown key={shown.id} attachment={shown} />
          {index > 0 && (
            <Button
              variant='ghost'
              size='icon'
              aria-label='Previous'
              className='absolute left-2 rounded-full bg-black/40 text-white hover:bg-black/60 hover:text-white'
              onClick={() => {
                move(-1)
              }}
            >
              <ChevronLeft />
            </Button>
          )}
          {index < media.length - 1 && (
            <Button
              variant='ghost'
              size='icon'
              aria-label='Next'
              className='absolute right-2 rounded-full bg-black/40 text-white hover:bg-black/60 hover:text-white'
              onClick={() => {
                move(1)
              }}
            >
              <ChevronRight />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default MediaViewer
