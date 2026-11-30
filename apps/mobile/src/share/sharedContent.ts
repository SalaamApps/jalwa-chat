import { ATTACHMENTS_PER_MESSAGE_MAX } from '@jalwa/shared/limits'
import type { ShareIntent } from 'expo-share-intent'

import type { PickedFile } from '../attachments/pickedFiles.ts'

/**
 * What another app shared, as the room's send screen takes it: files as picked files, at most as many as one message
 * holds, and the text, or the link alone when the app shared nothing else.
 */
export type SharedContent = { files: PickedFile[]; text: string; isLink: boolean; leftOutCount: number }

export const sharedContentOf = (shareIntent: Pick<ShareIntent, 'files' | 'text' | 'webUrl'>): SharedContent => {
  // The package's types say a name and type always come, but either can be missing, as from some Android apps
  const files = (shareIntent.files ?? []).map((file): PickedFile => ({
    uri: file.path,
    name: (file.fileName as string | null) || decodeURIComponent(file.path.split('/').at(-1) ?? '') || 'File',
    contentType: (file.mimeType as string | null) || 'application/octet-stream',
    sizeBytes: file.size,
    width: file.width,
    height: file.height,
    durationMs: file.duration,
  }))
  const text = shareIntent.text?.trim() || (shareIntent.webUrl ?? '')
  return {
    files: files.slice(0, ATTACHMENTS_PER_MESSAGE_MAX),
    text,
    // A web page shared on its own, such as from Safari
    isLink: text !== '' && text === shareIntent.webUrl,
    leftOutCount: Math.max(0, files.length - ATTACHMENTS_PER_MESSAGE_MAX),
  }
}

const countOf = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`)

// What is being shared, in a few words for the share screen, such as "2 photos and a message"
export const sharedSummaryOf = ({ files, text, isLink }: SharedContent): string => {
  const photos = files.filter((file) => file.contentType.startsWith('image/')).length
  const videos = files.filter((file) => file.contentType.startsWith('video/')).length
  const others = files.length - photos - videos
  const parts = [
    photos > 0 && countOf(photos, 'photo', 'photos'),
    videos > 0 && countOf(videos, 'video', 'videos'),
    others > 0 && countOf(others, 'file', 'files'),
    text && (files.length > 0 ? 'a message' : `A ${isLink ? 'link' : 'message'}`),
  ].filter((part): part is string => Boolean(part))
  if (parts.length === 0) return 'Nothing to share'
  if (parts.length === 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`
}

// A draft with what was shared added after what was there, as a new paragraph
export const withSharedText = (draft: string, text: string) => (draft.trim() ? `${draft.trimEnd()}\n\n${text}` : text)
