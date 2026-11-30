import type { PickedFile } from '../attachments/pickedFiles.ts'

type PendingShare = { roomId: string; files: PickedFile[]; caption: string }

// Shared files on their way from the share screen to the room it opens, where its send screen shows them
let pending: PendingShare | null = null

export const holdSharedFiles = (share: PendingShare) => {
  pending = share
}

// The shared files for this room, once: opening it again doesn't show them again
export const takeSharedFiles = (roomId: string): PendingShare | null => {
  if (pending?.roomId !== roomId) return null
  const taken = pending
  pending = null
  return taken
}
