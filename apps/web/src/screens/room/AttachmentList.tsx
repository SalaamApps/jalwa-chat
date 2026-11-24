import { AttachmentKind } from '@jalwa/shared/messages'
import { useEffect, useState } from 'react'

import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import request from '../../api/request.ts'

type Props = {
  attachments: AttachmentRow[]
}

const getDownloadUrl = async (storedFileId: string) =>
  (await request<{ url: string }>(`/files/${storedFileId}/download-url`)).url

// Opens the file from a link signed when clicked
const FileButton = ({ attachment }: { attachment: AttachmentRow }) => {
  const handleOpen = async () => {
    window.open(await getDownloadUrl(attachment.stored_file_id), '_blank', 'noopener')
  }

  return (
    <button
      className='rounded-md border border-zinc-200 px-3 py-2 text-left hover:bg-zinc-50'
      type='button'
      onClick={() => void handleOpen()}
    >
      <span className='block font-medium'>{attachment.name}</span>
      <span className='text-xs text-zinc-600'>
        {attachment.kind}
        {attachment.size_bytes ? `, ${Math.ceil(attachment.size_bytes / 1024)} KB` : ''}
      </span>
    </button>
  )
}

// A photo, video or voice note shown or played in place, from a link signed when it loads. One that fails to load,
// or whose link expires, falls back to the file's button.
const MediaPreview = ({ attachment }: { attachment: AttachmentRow }) => {
  const [url, setUrl] = useState<string | null>(null)
  const [hasFailed, setFailed] = useState(false)

  useEffect(() => {
    getDownloadUrl(attachment.stored_file_id).then(setUrl, () => {
      setFailed(true)
    })
  }, [attachment.stored_file_id])

  const handleError = () => {
    setFailed(true)
  }

  if (hasFailed) return <FileButton attachment={attachment} />
  if (!url) return <div className='size-32 rounded-md bg-zinc-100' />
  if (attachment.kind === AttachmentKind.audio) {
    return <audio controls src={url} aria-label={attachment.name} onError={handleError} />
  }
  if (attachment.kind === AttachmentKind.video) {
    return (
      <video
        controls
        className='max-h-48 max-w-xs rounded-md'
        src={url}
        aria-label={attachment.name}
        onError={handleError}
      />
    )
  }
  return (
    <img
      className='max-h-48 max-w-xs rounded-md border border-zinc-200'
      src={url}
      alt={attachment.name}
      onError={handleError}
    />
  )
}

const MEDIA_KINDS = new Set(['image', 'video', 'audio'])

// A message's files. Photos, videos and voice notes show inline. Other files open from a link signed when clicked.
const AttachmentList = ({ attachments }: Props) => {
  return (
    <div className='mt-1 flex flex-wrap gap-2'>
      {attachments.map((attachment) =>
        MEDIA_KINDS.has(attachment.kind) ? (
          <MediaPreview key={attachment.id} attachment={attachment} />
        ) : (
          <FileButton key={attachment.id} attachment={attachment} />
        ),
      )}
    </div>
  )
}

export default AttachmentList
