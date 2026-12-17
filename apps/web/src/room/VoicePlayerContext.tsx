import nextPlaybackRateOf, { type PlaybackRate } from '@jalwa/client/nextPlaybackRateOf'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import markVoiceNoteHeard from '@jalwa/client/writes/markVoiceNoteHeard'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { fileUrlOf } from './useFileUrl.ts'

type VoicePlayer = {
  // The voice note playing or paused, and how far in, from 0 to 1
  currentId: string | null
  isPlaying: boolean
  progress: number
  // The speed every note plays at, kept from one note to the next, as on the phone
  rate: PlaybackRate
  // Plays a note, then each in the queue after it, as the phone does
  play: (attachment: AttachmentRow, queue: AttachmentRow[]) => void
  pause: () => void
  seek: (progress: number) => void
  nextRate: () => void
}

const VoicePlayerContext = createContext<VoicePlayer | null>(null)

/**
 * One audio element for a room's voice notes, so one plays at a time, and the room's later notes play after it.
 * Leaving the room stops it.
 */
export const VoicePlayerProvider = ({ children }: { children: ReactNode }) => {
  const audio = useRef<HTMLAudioElement | null>(null)
  const queue = useRef<AttachmentRow[]>([])
  // Each play is numbered, so a slow link for an earlier click never plays over the note clicked since
  const playCount = useRef(0)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [isPlaying, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [rate, setRate] = useState<PlaybackRate>(1)

  const db = useClientDatabase()
  const userId = useWorkspace().me.user.id

  const start = useCallback(
    async (attachment: AttachmentRow) => {
      const count = ++playCount.current
      audio.current ??= new Audio()
      const element = audio.current
      setCurrentId(attachment.id)
      setProgress(0)
      // Playing a voice note that replied to the person stops it waiting for them
      markVoiceNoteHeard(db, { messageId: attachment.message_id, userId }).catch((error: unknown) => {
        console.error('[VOICE] Could not mark the voice note heard', error)
      })
      const url = await fileUrlOf(attachment.stored_file_id)
      if (count !== playCount.current) return
      element.src = url
      await element.play()
    },
    [db, userId],
  )

  useEffect(() => {
    audio.current ??= new Audio()
    const element = audio.current
    const handleTime = () => {
      if (element.duration) setProgress(element.currentTime / element.duration)
    }
    const handlePlay = () => {
      setPlaying(true)
    }
    const handlePause = () => {
      setPlaying(false)
    }
    const handleEnded = () => {
      const next = queue.current.shift()
      if (next) {
        void start(next)
        return
      }
      setCurrentId(null)
      setProgress(0)
    }
    element.addEventListener('timeupdate', handleTime)
    element.addEventListener('play', handlePlay)
    element.addEventListener('pause', handlePause)
    element.addEventListener('ended', handleEnded)
    return () => {
      element.pause()
      element.removeEventListener('timeupdate', handleTime)
      element.removeEventListener('play', handlePlay)
      element.removeEventListener('pause', handlePause)
      element.removeEventListener('ended', handleEnded)
    }
  }, [start])

  const play = useCallback(
    (attachment: AttachmentRow, next: AttachmentRow[]) => {
      // The note paused carries on from where it was
      if (attachment.id === currentId && audio.current?.src) {
        void audio.current.play()
        return
      }
      queue.current = next
      start(attachment).catch((error: unknown) => {
        console.error('[VOICE] Could not play the voice note', error)
        setPlaying(false)
      })
    },
    [currentId, start],
  )

  const pause = useCallback(() => {
    audio.current?.pause()
  }, [])

  const seek = useCallback((to: number) => {
    const element = audio.current
    if (element?.duration) element.currentTime = to * element.duration
  }, [])

  const nextRate = useCallback(() => {
    setRate(nextPlaybackRateOf)
  }, [])

  // A new source resets playbackRate to defaultPlaybackRate, so both carry the speed; the browser keeps the pitch
  useEffect(() => {
    audio.current ??= new Audio()
    audio.current.defaultPlaybackRate = rate
    audio.current.playbackRate = rate
  }, [rate])

  const value = useMemo(
    () => ({ currentId, isPlaying, progress, rate, play, pause, seek, nextRate }),
    [currentId, isPlaying, progress, rate, play, pause, seek, nextRate],
  )

  return <VoicePlayerContext value={value}>{children}</VoicePlayerContext>
}

export const useVoicePlayer = () => {
  const player = useContext(VoicePlayerContext)
  if (!player) throw new Error('useVoicePlayer needs a VoicePlayerProvider')
  return player
}
