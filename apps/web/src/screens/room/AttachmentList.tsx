import { useEffect, useState } from 'react'

import type { AttachmentRow } from './useRoomExtras.ts'
import request from '../../api/request.ts'

type Props = {
  attachments: AttachmentRow[]
}

const getDownloadUrl = async (storedFileId: string) =>
  (await request<{ url: string }>(`/files/${storedFileId}/download-url`)).url

const ImagePreview = ({ attachment }: { attachment: AttachmentRow }) => {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    getDownloadUrl(attachment.stored_file_id).then(setUrl, () => {
      setUrl(null)
    })
  }, [attachment.stored_file_id])

  if (!url) return <div className='size-32 rounded-md bg-zinc-100' />
  return <img className='max-h-48 max-w-xs rounded-md border border-zinc-200' src={url} alt={attachment.name} />
}

// A message's files. Images show inline. Other files open from a link signed when clicked.
const AttachmentList = ({ attachments }: Props) => {
  const handleOpen = async (attachment: AttachmentRow) => {
    window.open(await getDownloadUrl(attachment.stored_file_id), '_blank', 'noopener')
  }

  return (
    <div className='mt-1 flex flex-wrap gap-2'>
      {attachments.map((attachment) =>
        attachment.kind === 'image' ? (
          <ImagePreview key={attachment.id} attachment={attachment} />
        ) : (
          <button
            key={attachment.id}
            className='rounded-md border border-zinc-200 px-3 py-2 text-left hover:bg-zinc-50'
            type='button'
            onClick={() => void handleOpen(attachment)}
          >
            <span className='block font-medium'>{attachment.name}</span>
            <span className='text-xs text-zinc-600'>
              {attachment.kind}
              {attachment.size_bytes ? `, ${Math.ceil(attachment.size_bytes / 1024)} KB` : ''}
            </span>
          </button>
        ),
      )}
    </div>
  )
}

export default AttachmentList
