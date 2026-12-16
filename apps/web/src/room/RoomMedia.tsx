import { formatSize } from '@jalwa/client/fileSizes'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { FileText } from 'lucide-react'
import { useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.tsx'
import MediaViewer from './MediaViewer.tsx'
import { isMedia, MediaTile } from './MessageAttachments.tsx'
import { useRoom } from './RoomContext.tsx'
import { openFile } from './useFileUrl.ts'
import VoiceNote from './VoiceNote.tsx'
import { useVoicePlayer } from './VoicePlayerContext.tsx'

// Tiles drawn at a time, as each asks for its photo's link as it mounts
const TILES_SHOWN = 60

const Nothing = ({ children }: { children: string }) => (
  <p className='py-10 text-center text-sm text-muted-foreground'>{children}</p>
)

/**
 * A room's photos and videos as a grid, its files and its voice notes, the newest first, as the phone's media page
 * shows them: from what this browser has synced, so a long room's oldest may not show yet.
 */
const RoomMedia = () => {
  const { extras, nameOf } = useRoom()
  const player = useVoicePlayer()
  const [opened, setOpened] = useState<number | null>(null)
  const [tilesShown, setTilesShown] = useState(TILES_SHOWN)
  const newestFirst = [...extras.attachmentsByMessage.values()]
    .flat()
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  const media = newestFirst.filter(isMedia)
  const files = newestFirst.filter((attachment) => attachment.kind === AttachmentKind.file)
  const voiceNotes = newestFirst.filter((attachment) => attachment.kind === AttachmentKind.audio)

  // A voice note plays, then each one sent after it
  const handlePlayVoice = (attachment: AttachmentRow) => {
    player.play(attachment, voiceNotes.slice(0, voiceNotes.indexOf(attachment)).toReversed())
  }

  return (
    <Tabs defaultValue='media' className='gap-3'>
      <TabsList className='w-full'>
        <TabsTrigger value='media'>Media {media.length}</TabsTrigger>
        <TabsTrigger value='files'>Files {files.length}</TabsTrigger>
        <TabsTrigger value='voice'>Voice {voiceNotes.length}</TabsTrigger>
      </TabsList>
      <TabsContent value='media'>
        {media.length === 0 && <Nothing>No photos or videos yet.</Nothing>}
        <div className='grid grid-cols-3 gap-0.5'>
          {media.slice(0, tilesShown).map((attachment, index) => (
            <MediaTile
              key={attachment.id}
              className='aspect-square rounded-none'
              attachment={attachment}
              more={0}
              onOpen={() => {
                setOpened(index)
              }}
            />
          ))}
        </div>
        {media.length > tilesShown && (
          <Button
            variant='ghost'
            size='sm'
            className='mt-2 w-full'
            onClick={() => {
              setTilesShown(tilesShown + TILES_SHOWN)
            }}
          >
            Show more
          </Button>
        )}
      </TabsContent>
      <TabsContent value='files'>
        {files.length === 0 && <Nothing>No files yet.</Nothing>}
        <ul className='flex flex-col'>
          {files.map((attachment) => (
            <li key={attachment.id}>
              <button
                type='button'
                className='flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted'
                onClick={() => {
                  openFile(attachment.stored_file_id).catch((error: unknown) => {
                    console.error('[ROOM] Could not open the file', error)
                  })
                }}
              >
                <FileText className='size-7 shrink-0 text-muted-foreground' />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate text-sm font-medium'>{attachment.name}</span>
                  <span className='truncate text-xs text-muted-foreground'>
                    {[
                      attachment.size_bytes ? formatSize(attachment.size_bytes) : null,
                      nameOf(attachment.author_user_id),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </TabsContent>
      <TabsContent value='voice' className='flex flex-col gap-3'>
        {voiceNotes.length === 0 && <Nothing>No voice notes yet.</Nothing>}
        {voiceNotes.map((attachment) => (
          <div key={attachment.id} className='flex flex-col gap-1 rounded-lg bg-bubble p-2'>
            <span className='px-1 text-xs font-medium text-muted-foreground'>{nameOf(attachment.author_user_id)}</span>
            <VoiceNote attachment={attachment} isMine={false} onPlay={handlePlayVoice} />
          </div>
        ))}
      </TabsContent>
      {opened !== null && (
        <MediaViewer
          media={media}
          startIndex={opened}
          senderNameOf={(attachment) => nameOf(attachment.author_user_id)}
          onClose={() => {
            setOpened(null)
          }}
        />
      )}
    </Tabs>
  )
}

export default RoomMedia
